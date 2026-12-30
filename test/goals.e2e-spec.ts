import { Database, schema } from "@/infra/database";
import {
  addPosition,
  cdbPosition,
  createSimulationsEnvironment,
  issuePaths,
  type SimulationsEnvironment,
  unquotedPosition,
} from "./utils/simulations";

const userAssumptions = { annualReturnPct: "10", annualInflationPct: "4" };
const goalRun = {
  kind: "goal",
  input: { targetCents: 10_000_000, months: 60, initialCents: 1_000_000 },
};

describe("metas (e2e)", () => {
  let env: SimulationsEnvironment;

  beforeAll(async () => {
    env = await createSimulationsEnvironment();
  });

  afterAll(() => env?.close());

  const as = (userId: string) => env.as(userId);

  beforeAll(async () => {
    await env.jobs.syncReferenceRates(new Date());
  });

  const manualGoal = {
    name: "Viagem",
    targetCents: 10_000_000,
    targetDate: "2031-10-22",
    currentAmountCents: 2_500_000,
  };

  it("meta antiga com prazo que estoura o cálculo ainda aparece e pode ser corrigida", async () => {
    const userId = await env.users.create();
    const api = await as(userId);
    const { id } = (
      await api.post("/v1/goals", { ...manualGoal, currentAmountCents: 0 }).expect(201)
    ).body as { id: string };
    await env.users.sql`update public.goals set target_date = '9999-12-31' where id = ${id}`;
    const list = await api.get("/v1/goals").expect(200);
    expect(list.body.data[0]).toMatchObject({
      id,
      targetTodayCents: null,
      progress: { pct: "0.00", requiredContribution: null },
    });
    await api.patch(`/v1/goals/${id}`, { targetDate: "2031-10-22" }).expect(200);
    await api.delete(`/v1/goals/${id}`).expect(204);
  });

  it("progresso manual: porcentagem, alvo de hoje e aporte estimado", async () => {
    const api = await as(await env.users.create());
    const created = await api.post("/v1/goals", manualGoal).expect(201);
    const id = created.body.id as string;
    expect(created.body).toMatchObject({
      name: "Viagem",
      targetCents: 10_000_000,
      targetDate: "2031-10-22",
      simulationId: null,
      progressSource: "manual",
      currentAmountCents: 2_500_000,
      currentAmountDate: "2026-10-22",
      positionIds: [],
      progress: {
        currentCents: 2_500_000,
        pct: "25.00",
        remainingCents: 7_500_000,
        achieved: false,
        monthsLeft: 60,
        unvaluedPositions: 0,
      },
      assumptions: {
        annualReturnPct: "13.65",
        annualInflationPct: "4.58",
        annualReturnSource: "cdi",
      },
      fromSimulation: null,
      disclaimer: expect.stringContaining("não promessa"),
    });
    expect(created.body.targetTodayCents).toBeLessThan(10_000_000);
    // Meta mais longe que o prazo curto: a premissa padrão é a de longo prazo.
    const far = await api
      .post("/v1/goals", { ...manualGoal, targetDate: "2046-10-22" })
      .expect(201);
    expect(far.body.assumptions).toMatchObject({
      annualReturnPct: "8.7632",
      annualReturnSource: "long_term_real",
      annualReturnReason: expect.stringContaining("Prazo de 20 anos (acima de 5 anos)"),
    });
    await api.delete(`/v1/goals/${far.body.id}`).expect(204);
    expect(created.body.progress.requiredContribution.monthlyTodayCents).toBeGreaterThan(0);

    const cleared = await api.patch(`/v1/goals/${id}`, { currentAmountCents: null }).expect(200);
    expect(cleared.body).toMatchObject({
      currentAmountCents: null,
      currentAmountDate: null,
      progress: { currentCents: null, pct: null, requiredContribution: null },
    });

    const reached = await api
      .patch(`/v1/goals/${id}`, { currentAmountCents: 12_000_000, name: "Viagem longa" })
      .expect(200);
    expect(reached.body).toMatchObject({
      name: "Viagem longa",
      progress: { pct: "120.00", remainingCents: 0, achieved: true },
    });

    expect((await api.get("/v1/goals").expect(200)).body.data).toHaveLength(1);
    await api.delete(`/v1/goals/${id}`).expect(204);
    await api.get(`/v1/goals/${id}`).expect(404);
  });

  it("valida datas, origem do progresso e campos obrigatórios", async () => {
    const api = await as(await env.users.create());
    const past = await api
      .post("/v1/goals", { ...manualGoal, targetDate: "2026-10-21" })
      .expect(422);
    expect(issuePaths(past.body)).toEqual(["targetDate"]);
    const tooFar = await api
      .post("/v1/goals", { ...manualGoal, targetDate: "9999-12-31" })
      .expect(422);
    expect(issuePaths(tooFar.body)).toEqual(["targetDate"]);
    await api.post("/v1/goals", { name: "Sem alvo" }).expect(422);
    const positionsWithAmount = await api
      .post("/v1/goals", { ...manualGoal, progressSource: "positions" })
      .expect(422);
    expect(issuePaths(positionsWithAmount.body)).toEqual(["currentAmountCents"]);
    const manualWithPositions = await api
      .post("/v1/goals", {
        ...manualGoal,
        positionIds: ["6f1c5f6e-8b8a-4b8e-9a51-3f0a7b2a1c11"],
      })
      .expect(422);
    expect(issuePaths(manualWithPositions.body)).toEqual(["positionIds"]);

    const { body } = await api.post("/v1/goals", manualGoal).expect(201);
    await api.patch(`/v1/goals/${body.id}`, {}).expect(422);
  });

  it("progresso por posições: soma, posição sem valor e uma meta por posição", async () => {
    const owner = await as(await env.users.create());
    const other = await as(await env.users.create());
    const cdbId = await addPosition(owner, cdbPosition);
    const knriId = await addPosition(owner, unquotedPosition);
    const foreignId = await addPosition(other, cdbPosition);

    const created = await owner
      .post("/v1/goals", {
        name: "Reserva",
        targetCents: 5_000_000,
        targetDate: "2028-10-22",
        progressSource: "positions",
        positionIds: [cdbId, knriId],
      })
      .expect(201);
    const goalId = created.body.id as string;
    expect(created.body).toMatchObject({
      progressSource: "positions",
      currentAmountCents: null,
      positionIds: [cdbId, knriId].sort(),
      progress: { currentCents: 1_100_000, pct: "22.00", unvaluedPositions: 1, monthsLeft: 24 },
    });

    const second = {
      name: "Outra",
      targetCents: 1_000_000,
      targetDate: "2027-10-22",
      progressSource: "positions",
      positionIds: [cdbId],
    };
    const taken = await owner.post("/v1/goals", second).expect(409);
    expect(taken.body.error).toMatchObject({
      code: "CONFLICT",
      details: { positionIds: [cdbId] },
    });
    const foreign = await owner
      .post("/v1/goals", { ...second, positionIds: [foreignId] })
      .expect(422);
    expect(issuePaths(foreign.body)).toEqual(["positionIds.0"]);

    const onlyKnri = await owner
      .patch(`/v1/goals/${goalId}`, { positionIds: [knriId] })
      .expect(200);
    expect(onlyKnri.body).toMatchObject({
      positionIds: [knriId],
      progress: {
        currentCents: null,
        pct: null,
        unvaluedPositions: 1,
        requiredContribution: null,
      },
    });
    const secondGoal = await owner.post("/v1/goals", second).expect(201);
    expect(secondGoal.body.progress.currentCents).toBe(1_100_000);

    // Mudar para manual tira as posições.
    const manual = await owner
      .patch(`/v1/goals/${goalId}`, { progressSource: "manual", currentAmountCents: 300_000 })
      .expect(200);
    expect(manual.body).toMatchObject({
      progressSource: "manual",
      positionIds: [],
      progress: { currentCents: 300_000 },
    });

    // Apagar a posição tira o vínculo.
    await owner.delete(`/v1/investments/positions/${cdbId}`).expect(204);
    const afterDelete = await owner.get(`/v1/goals/${secondGoal.body.id}`).expect(200);
    expect(afterDelete.body).toMatchObject({ positionIds: [], progress: { currentCents: null } });

    await other.get(`/v1/goals/${goalId}`).expect(404);
    await other.patch(`/v1/goals/${goalId}`, { name: "x" }).expect(404);
    await other.delete(`/v1/goals/${goalId}`).expect(404);
    expect((await other.get("/v1/goals").expect(200)).body.data).toEqual([]);
  });

  it("cria a partir de uma simulação salva; apagar a simulação mantém a meta", async () => {
    const owner = await as(await env.users.create());
    const other = await as(await env.users.create());
    const simulation = (
      await owner
        .post("/v1/simulations", { ...goalRun, name: "Carro", assumptions: userAssumptions })
        .expect(201)
    ).body;

    // O alvo da simulação é R$ 100 mil de hoje; com a inflação salva (4% ao ano), na data
    // da meta, 5 anos depois, ele vale 100.000 × 1,04^5 = R$ 121.665,29 nominais.
    expect(simulation.result.goalSuggestion).toEqual({
      targetTodayCents: 10_000_000,
      targetNominalCents: 12_166_529,
      months: 60,
    });
    const goal = await owner.post("/v1/goals", { simulationId: simulation.id }).expect(201);
    expect(goal.body).toMatchObject({
      name: "Carro",
      targetCents: 12_166_529,
      targetDate: "2031-10-22",
      simulationId: simulation.id,
      progressSource: "manual",
      currentAmountCents: null,
      fromSimulation: {
        targetTodayCents: 10_000_000,
        annualInflationPct: "4",
        months: 60,
        targetNominalCents: 12_166_529,
      },
    });
    // Outra data: a conversão usa o prazo até ela (39 meses), não o da simulação.
    const custom = await owner
      .post("/v1/goals", {
        simulationId: simulation.id,
        name: "Carro novo",
        targetDate: "2030-01-31",
      })
      .expect(201);
    expect(custom.body).toMatchObject({
      name: "Carro novo",
      targetDate: "2030-01-31",
      targetCents: 11_359_477,
      fromSimulation: {
        targetTodayCents: 10_000_000,
        months: 39,
        targetNominalCents: 11_359_477,
      },
    });
    // Valor informado: nada a converter. Mudar valor ou data apaga a conversão.
    const explicit = await owner
      .post("/v1/goals", { simulationId: simulation.id, targetCents: 5_000_000 })
      .expect(201);
    expect(explicit.body).toMatchObject({ targetCents: 5_000_000, fromSimulation: null });
    const moved = await owner
      .patch(`/v1/goals/${custom.body.id}`, { targetDate: "2032-01-31" })
      .expect(200);
    expect(moved.body).toMatchObject({ targetCents: 11_359_477, fromSimulation: null });
    const renamed = await owner
      .patch(`/v1/goals/${goal.body.id}`, { name: "Carro usado" })
      .expect(200);
    expect(renamed.body.fromSimulation).toMatchObject({ targetNominalCents: 12_166_529 });

    const foreign = await other.post("/v1/goals", { simulationId: simulation.id }).expect(422);
    expect(issuePaths(foreign.body)).toEqual(["simulationId"]);

    await owner.delete(`/v1/simulations/${simulation.id}`).expect(204);
    const kept = await owner.get(`/v1/goals/${goal.body.id}`).expect(200);
    expect(kept.body.simulationId).toBeNull();
  });

  it("RLS: não aponta meta para simulação nem vínculo para posição de outra conta", async () => {
    const ownerId = await env.users.create();
    const otherId = await env.users.create();
    const owner = await as(ownerId);
    const other = await as(otherId);
    const simulationId = (
      await owner
        .post("/v1/simulations", { ...goalRun, name: "Minha", assumptions: userAssumptions })
        .expect(201)
    ).body.id as string;
    const positionId = await addPosition(owner, cdbPosition);
    const otherGoalId = (await other.post("/v1/goals", manualGoal).expect(201)).body.id as string;

    const database = env.app.get(Database);
    const goal = {
      userId: otherId,
      name: "Fura",
      targetCents: 1_000,
      targetDate: "2030-01-01",
    };
    await expect(
      database.withUser(otherId, (tx) => tx.insert(schema.goals).values({ ...goal, simulationId })),
    ).rejects.toThrow();
    // simulation_id nulo passa pela policy restritiva.
    await expect(
      database.withUser(otherId, (tx) => tx.insert(schema.goals).values(goal)),
    ).resolves.toBeDefined();
    await expect(
      database.withUser(otherId, (tx) =>
        tx
          .insert(schema.goalPositions)
          .values({ goalId: otherGoalId, positionId, userId: otherId }),
      ),
    ).rejects.toThrow();
  });
});
