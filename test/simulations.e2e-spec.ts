import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import Redis from "ioredis";
import request from "supertest";
import type { App } from "supertest/types";
import { Database, schema } from "@/infra/database";
import { HTTP_FETCH } from "@/integrations";
import { MarketJobsService } from "@/modules/market/market-jobs.service";
import type { SimulationRun } from "@/shared/schemas";
import { WorkerModule } from "@/worker.module";
import { fixtureFetch } from "./utils/fixture-fetch";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

/** Quinta, 10h em São Paulo. Nas fixtures da Brapi: CDI 13,65% ao ano (19/10), Selic 13,75%, IPCA 4,58%. */
const NOW = new Date("2026-10-22T13:00:00Z");
const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;

/** Só o relógio (Date) é falso, e anda a partir de `now`; timers continuam reais. */
function freezeClock(now: Date) {
  jest.useFakeTimers({
    now,
    advanceTimers: true,
    doNotFake: [
      "hrtime",
      "nextTick",
      "performance",
      "queueMicrotask",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "requestIdleCallback",
      "cancelIdleCallback",
      "setImmediate",
      "clearImmediate",
      "setInterval",
      "clearInterval",
      "setTimeout",
      "clearTimeout",
    ],
  });
}

async function clearMarketCache() {
  const redis = new Redis(process.env.REDIS_URL!);
  try {
    const keys = await redis.keys("guara:market:*");
    if (keys.length > 0) await redis.del(...keys);
  } finally {
    await redis.quit();
  }
}

type Run<K extends SimulationRun["kind"]> = Extract<SimulationRun, { kind: K }>;

const userAssumptions = { annualReturnPct: "10", annualInflationPct: "4" };

describe("simulador e metas (e2e)", () => {
  const users = createUserFactory();
  const fake = fixtureFetch();
  let savedRates: Record<string, unknown>[] = [];
  let createdCatalog = false;
  let app: INestApplication<App>;
  let auth: TestAuth;
  let worker: INestApplicationContext;
  let jobs: MarketJobsService;

  // CDI, Selic e IPCA vêm do `/v2/macro` da Brapi, que só existe a partir do plano Startup.
  const originalPlan = process.env.BRAPI_PLAN;

  beforeAll(async () => {
    process.env.BRAPI_PLAN = "startup";
    freezeClock(NOW);
    // As taxas são globais: guarda as da base local e começa sem nenhuma.
    savedRates = await users.sql`select * from public.reference_rates`;
    await users.sql`delete from public.reference_rates`;
    // No catálogo, mas a fonte falsa não tem cotação dele: posição sem valor.
    const rows = await users.sql`
      insert into public.asset_catalog (symbol, name, asset_type, last_synced_at)
      values ('KNRI11', 'KINEA RENDA IMOBILIARIA', 'fii', now())
      on conflict (symbol) do nothing
      returning symbol
    `;
    createdCatalog = rows.length > 0;
    await clearMarketCache();
    ({ app, auth } = await createTestApp([[HTTP_FETCH, fake.fetchFn]]));
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(HTTP_FETCH)
      .useValue(fake.fetchFn)
      .compile();
    worker = await moduleRef.createNestApplication({ logger: ["error"] }).init();
    jobs = worker.get(MarketJobsService);
  });

  afterAll(async () => {
    if (originalPlan === undefined) delete process.env.BRAPI_PLAN;
    else process.env.BRAPI_PLAN = originalPlan;
    jest.useRealTimers();
    await app?.close();
    await worker?.close();
    await users.sql`delete from public.reference_rates`;
    for (const row of savedRates)
      await users.sql`insert into public.reference_rates ${users.sql(row)}`;
    if (createdCatalog) await users.sql`delete from public.asset_catalog where symbol = 'KNRI11'`;
    await clearMarketCache();
    await users.cleanup();
  });

  const as = async (userId: string) => {
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    const server = app.getHttpServer();
    return {
      get: (path: string) => request(server).get(path).set("Authorization", authorization),
      post: (path: string, body: object) =>
        request(server).post(path).set("Authorization", authorization).send(body),
      patch: (path: string, body: object) =>
        request(server).patch(path).set("Authorization", authorization).send(body),
      delete: (path: string) => request(server).delete(path).set("Authorization", authorization),
    };
  };
  type Api = Awaited<ReturnType<typeof as>>;

  const cdb = {
    instrumentType: "cdb",
    name: "CDB Banco X 110% CDI",
    quantity: "1",
    averagePriceCents: 1_000_000,
    manualValueCents: 1_100_000,
    manualValueDate: "2026-10-01",
  };
  const knri11 = {
    instrumentType: "fii",
    symbol: "KNRI11",
    quantity: "10",
    averagePriceCents: 15_000,
  };
  const goalRun = {
    kind: "goal",
    input: { targetCents: 10_000_000, months: 60, initialCents: 1_000_000 },
  };

  const issuePaths = (body: unknown) =>
    (body as { error: { details: { issues: { path: string }[] } } }).error.details.issues.map(
      (issue) => issue.path,
    );

  async function position(api: Api, body: object): Promise<string> {
    return (await api.post("/v1/investments/positions", body).expect(201)).body.id as string;
  }

  describe("taxas de referência", () => {
    it("sem taxa salva: null nos padrões e 422 sem premissas do usuário", async () => {
      const api = await as(await users.create());
      const emptyRate = { pct: null, referenceDate: null, syncedAt: null, stale: null };

      const defaults = await api.get("/v1/simulations/defaults").expect(200);
      expect(defaults.body).toEqual({
        assumptions: { annualReturnPct: null, annualInflationPct: null, annualRealReturnPct: null },
        returnByHorizon: {
          shortHorizonMaxMonths: 60,
          longTermRealReturnPct: "4",
          longTermAnnualReturnPct: null,
        },
        referenceRates: { cdi: emptyRate, selicTarget: emptyRate, ipca12m: emptyRate },
        portfolio: { investedCents: 0, unvaluedPositions: 0 },
        maxMonths: 1200,
        disclaimer: expect.stringContaining("não promessa de retorno"),
      });

      const missing = await api.post("/v1/simulations/run", goalRun).expect(422);
      expect(missing.body.error.code).toBe("VALIDATION_ERROR");
      expect(issuePaths(missing.body)).toEqual([
        "assumptions.annualReturnPct",
        "assumptions.annualInflationPct",
      ]);
      const onlyReturn = await api
        .post("/v1/simulations/run", { ...goalRun, assumptions: { annualReturnPct: "10" } })
        .expect(422);
      expect(issuePaths(onlyReturn.body)).toEqual(["assumptions.annualInflationPct"]);

      const run = await api
        .post("/v1/simulations/run", { ...goalRun, assumptions: userAssumptions })
        .expect(200);
      expect(run.body.assumptions).toMatchObject({
        annualReturnPct: "10",
        annualInflationPct: "4",
        annualReturnSource: "user",
        annualInflationSource: "user",
        annualReturnReferenceDate: null,
        annualInflationReferenceDate: null,
        annualReturnReason: "Rentabilidade informada por você.",
        annualInflationReason: "Inflação informada por você.",
        longTermRealReturnPct: null,
      });
      // Prazo longo sem IPCA: a taxa padrão sai da inflação, então só ela falta.
      const longMissing = await api
        .post("/v1/simulations/run", { ...goalRun, input: { ...goalRun.input, months: 120 } })
        .expect(422);
      expect(issuePaths(longMissing.body)).toEqual(["assumptions.annualInflationPct"]);
    });

    it("sincroniza da Brapi; com a fonte fora do ar, fica o último valor e a data", async () => {
      const userId = await users.create();
      const api = await as(userId);
      await expect(jobs.syncReferenceRates(new Date())).resolves.toEqual({
        updated: ["cdi", "selic_target", "ipca_12m"],
        failed: [],
      });

      const fresh = await api.get("/v1/simulations/defaults").expect(200);
      expect(fresh.body.assumptions).toEqual({
        annualReturnPct: "13.65",
        annualInflationPct: "4.58",
        annualRealReturnPct: "8.67",
      });
      expect(fresh.body.returnByHorizon).toEqual({
        shortHorizonMaxMonths: 60,
        longTermRealReturnPct: "4",
        longTermAnnualReturnPct: "8.7632",
      });
      expect(fresh.body.referenceRates).toEqual({
        cdi: {
          pct: "13.65",
          referenceDate: "2026-10-19",
          syncedAt: expect.any(String),
          stale: false,
        },
        selicTarget: expect.objectContaining({ pct: "13.75", stale: false }),
        ipca12m: expect.objectContaining({
          pct: "4.58",
          referenceDate: "2026-09-01",
          stale: false,
        }),
      });
      const syncedAt = fresh.body.referenceRates.cdi.syncedAt as string;

      // Três dias depois, a Brapi fora do ar: o job falha e nada é apagado.
      jest.setSystemTime(NOW.getTime() + THREE_DAYS);
      fake.setDown(true);
      try {
        // Token novo: o de antes já venceu no relógio adiantado.
        const later = await as(userId);
        await expect(jobs.syncReferenceRates(new Date())).rejects.toThrow(
          "nenhuma taxa de referência atualizada",
        );
        const stale = await later.get("/v1/simulations/defaults").expect(200);
        expect(stale.body.assumptions.annualReturnPct).toBe("13.65");
        expect(stale.body.referenceRates.cdi).toEqual({
          pct: "13.65",
          referenceDate: "2026-10-19",
          syncedAt,
          stale: true,
        });

        const run = await later.post("/v1/simulations/run", goalRun).expect(200);
        expect(run.body.assumptions).toMatchObject({
          annualReturnPct: "13.65",
          annualInflationPct: "4.58",
          annualReturnSource: "cdi",
          annualInflationSource: "ipca_12m",
          annualReturnReferenceDate: "2026-10-19",
          annualInflationReferenceDate: "2026-09-01",
        });
        // O usuário troca só uma premissa; a outra continua a taxa de referência.
        const mixed = await later
          .post("/v1/simulations/run", { ...goalRun, assumptions: { annualReturnPct: "11.5" } })
          .expect(200);
        expect(mixed.body.assumptions).toMatchObject({
          annualReturnSource: "user",
          annualReturnReferenceDate: null,
          annualInflationSource: "ipca_12m",
        });
      } finally {
        fake.setDown(false);
        jest.setSystemTime(NOW);
      }
    });
  });

  describe("simulador", () => {
    beforeAll(async () => {
      await jobs.syncReferenceRates(new Date());
    });

    it("aposentadoria parte da carteira e mostra valores nominais e de hoje", async () => {
      const api = await as(await users.create());
      await position(api, cdb);
      const { body } = await api
        .post("/v1/simulations/run", {
          kind: "retirement",
          input: {
            currentAge: 35,
            retirementAge: 65,
            monthlyContributionCents: 100_000,
            desiredMonthlyIncomeCents: 1_000_000,
          },
        })
        .expect(200);
      expect(body.kind).toBe("retirement");
      expect(body.input).toEqual({
        currentAge: 35,
        retirementAge: 65,
        incomeUntilAge: 90,
        initialCents: 1_100_000,
        initialSource: "portfolio",
        monthlyContributionCents: 100_000,
        desiredMonthlyIncomeCents: 1_000_000,
      });
      const { accumulation, income, desired } = (body as Run<"retirement">).result;
      expect(accumulation.finalNominalCents).toBeGreaterThan(accumulation.finalTodayCents);
      expect(income.sustainableMonthlyNominalCents).toBeGreaterThan(
        income.sustainableMonthlyTodayCents,
      );
      expect(desired!.monthlyNominalCents).toBeGreaterThan(desired!.monthlyTodayCents);
      expect(body.result.goalSuggestion).toEqual({
        targetTodayCents: desired!.requiredPatrimonyTodayCents,
        targetNominalCents: desired!.requiredPatrimonyNominalCents,
        months: 360,
      });
      // 55 anos entre acumular e viver da renda: prazo longo, taxa real de longo prazo + IPCA.
      expect(body.assumptions).toMatchObject({
        annualReturnPct: "8.7632",
        annualInflationPct: "4.58",
        annualRealReturnPct: "4.00",
        annualReturnSource: "long_term_real",
        annualReturnReferenceDate: null,
        horizonMonths: 660,
        shortHorizonMaxMonths: 60,
        longTermRealReturnPct: "4",
      });
      expect(body.assumptions.annualReturnReason).toBe(
        "Prazo de 55 anos (acima de 5 anos): o CDI de hoje não deve durar o prazo todo, então " +
          "a rentabilidade padrão é uma taxa de longo prazo de 4% ao ano acima da inflação de " +
          "4,58% ao ano, ou 8,7632% ao ano.",
      );
      expect(body.summary).toMatch(/estimativa|valores de hoje/i);
      expect(body.disclaimer).toContain("não é recomendação");

      const withInitial = await api
        .post("/v1/simulations/run", {
          kind: "retirement",
          input: { currentAge: 35, retirementAge: 65, initialCents: 0 },
        })
        .expect(200);
      expect(withInitial.body.input).toMatchObject({ initialCents: 0, initialSource: "user" });
    });

    it("objetivo e cortar um gasto", async () => {
      const api = await as(await users.create());
      const goal = await api.post("/v1/simulations/run", goalRun).expect(200);
      expect(goal.body.result.targetTodayCents).toBe(10_000_000);
      expect(goal.body.result.targetNominalCents).toBeGreaterThan(10_000_000);
      expect(goal.body.result.required.monthlyTodayCents).toBeGreaterThan(0);
      expect(goal.body.result.withContribution).toBeNull();
      expect(goal.body.result.goalSuggestion).toEqual({
        targetTodayCents: 10_000_000,
        targetNominalCents: goal.body.result.targetNominalCents,
        months: 60,
      });
      // 5 anos é o limite do prazo curto: CDI atual.
      expect(goal.body.assumptions).toMatchObject({
        annualReturnPct: "13.65",
        annualReturnSource: "cdi",
        annualReturnReferenceDate: "2026-10-19",
        horizonMonths: 60,
        longTermRealReturnPct: null,
        annualReturnReason:
          "Prazo de 5 anos (até 5 anos): rentabilidade padrão pelo CDI atual, de 13,65% ao ano.",
        annualInflationReason: "Inflação padrão pelo IPCA acumulado em 12 meses.",
      });
      // Um mês a mais já é prazo longo; o usuário continua podendo informar a taxa.
      const longer = { ...goalRun, input: { ...goalRun.input, months: 61 } };
      const long = await api.post("/v1/simulations/run", longer).expect(200);
      expect(long.body.assumptions).toMatchObject({
        annualReturnPct: "8.7632",
        annualReturnSource: "long_term_real",
      });
      const own = await api
        .post("/v1/simulations/run", { ...longer, assumptions: { annualReturnPct: "12" } })
        .expect(200);
      expect(own.body.assumptions).toMatchObject({
        annualReturnPct: "12",
        annualReturnSource: "user",
        annualInflationSource: "ipca_12m",
      });

      const cut = await api
        .post("/v1/simulations/run", {
          kind: "spending_cut",
          input: { monthlyAmountCents: 30_000, months: 120, description: "delivery" },
        })
        .expect(200);
      expect(cut.body.input).toEqual({
        monthlyAmountCents: 30_000,
        months: 120,
        description: "delivery",
        source: null,
      });
      const cutResult = (cut.body as Run<"spending_cut">).result;
      expect(cutResult.invested.finalTodayCents).toBeGreaterThan(cutResult.notInvested.todayCents);
      expect(cut.body.sourceNote).toContain("Valor informado por você");
    });

    it("valida a entrada e o limite do resultado", async () => {
      const api = await as(await users.create());
      const backwards = await api
        .post("/v1/simulations/run", {
          kind: "retirement",
          input: { currentAge: 60, retirementAge: 50 },
        })
        .expect(422);
      expect(issuePaths(backwards.body)).toContain("input.retirementAge");

      await api.post("/v1/simulations/run", { kind: "loan", input: {} }).expect(422);
      await api
        .post("/v1/simulations/run", { ...goalRun, input: { ...goalRun.input, extra: 1 } })
        .expect(422);
      const badRate = await api
        .post("/v1/simulations/run", { ...goalRun, assumptions: { annualReturnPct: "13,65" } })
        .expect(422);
      expect(issuePaths(badRate.body)).toContain("assumptions.annualReturnPct");

      const huge = await api
        .post("/v1/simulations/run", {
          kind: "spending_cut",
          input: { monthlyAmountCents: 10_000_000_000_000, months: 1200 },
          assumptions: { annualReturnPct: "100", annualInflationPct: "0" },
        })
        .expect(422);
      expect(huge.body.error.message).toContain("R$ 90 trilhões");
    });

    it("salva, lista, lê, renomeia e apaga; outra conta não vê", async () => {
      const owner = await as(await users.create());
      const other = await as(await users.create());

      const created = await owner
        .post("/v1/simulations", {
          ...goalRun,
          name: "Entrada do apê",
          assumptions: userAssumptions,
        })
        .expect(201);
      const id = created.body.id as string;
      expect(created.body).toMatchObject({
        id: expect.any(String),
        name: "Entrada do apê",
        kind: "goal",
        input: { targetCents: 10_000_000, months: 60, initialCents: 1_000_000 },
        assumptions: { annualReturnPct: "10", annualReturnSource: "user" },
      });
      const run = await owner
        .post("/v1/simulations/run", { ...goalRun, assumptions: userAssumptions })
        .expect(200);
      expect(created.body.result).toEqual(run.body.result);

      await owner.post("/v1/simulations", { ...goalRun }).expect(422); // sem nome
      await owner
        .post("/v1/simulations", { ...goalRun, name: "Padrão" })
        .expect(201)
        .expect(({ body }) => expect(body.assumptions.annualReturnSource).toBe("cdi"));

      const list = await owner.get("/v1/simulations").expect(200);
      expect((list.body as { data: { name: string }[] }).data.map((s) => s.name)).toEqual([
        "Padrão",
        "Entrada do apê",
      ]);
      const read = await owner.get(`/v1/simulations/${id}`).expect(200);
      expect(read.body).toEqual(created.body);

      const renamed = await owner.patch(`/v1/simulations/${id}`, { name: "Entrada" }).expect(200);
      expect(renamed.body.name).toBe("Entrada");
      expect(renamed.body.result).toEqual(created.body.result);
      await owner.patch(`/v1/simulations/${id}`, { name: "" }).expect(422);

      expect((await other.get("/v1/simulations").expect(200)).body.data).toEqual([]);
      await other.get(`/v1/simulations/${id}`).expect(404);
      await other.patch(`/v1/simulations/${id}`, { name: "x" }).expect(404);
      await other.delete(`/v1/simulations/${id}`).expect(404);

      await owner.delete(`/v1/simulations/${id}`).expect(204);
      await owner.get(`/v1/simulations/${id}`).expect(404);
      await owner.delete(`/v1/simulations/${id}`).expect(404);
    });
  });

  describe("metas", () => {
    beforeAll(async () => {
      await jobs.syncReferenceRates(new Date());
    });

    const manualGoal = {
      name: "Viagem",
      targetCents: 10_000_000,
      targetDate: "2031-10-22",
      currentAmountCents: 2_500_000,
    };

    it("progresso manual: porcentagem, alvo de hoje e aporte estimado", async () => {
      const api = await as(await users.create());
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
      const api = await as(await users.create());
      const past = await api
        .post("/v1/goals", { ...manualGoal, targetDate: "2026-10-21" })
        .expect(422);
      expect(issuePaths(past.body)).toEqual(["targetDate"]);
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
      const owner = await as(await users.create());
      const other = await as(await users.create());
      const cdbId = await position(owner, cdb);
      const knriId = await position(owner, knri11);
      const foreignId = await position(other, cdb);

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
      const owner = await as(await users.create());
      const other = await as(await users.create());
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
      const ownerId = await users.create();
      const otherId = await users.create();
      const owner = await as(ownerId);
      const other = await as(otherId);
      const simulationId = (
        await owner
          .post("/v1/simulations", { ...goalRun, name: "Minha", assumptions: userAssumptions })
          .expect(201)
      ).body.id as string;
      const positionId = await position(owner, cdb);
      const otherGoalId = (await other.post("/v1/goals", manualGoal).expect(201)).body.id as string;

      const database = app.get(Database);
      const goal = {
        userId: otherId,
        name: "Fura",
        targetCents: 1_000,
        targetDate: "2030-01-01",
      };
      await expect(
        database.withUser(otherId, (tx) =>
          tx.insert(schema.goals).values({ ...goal, simulationId }),
        ),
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

  it("OpenAPI descreve as rotas novas, inclusive as uniões por kind", async () => {
    const { body } = await request(app.getHttpServer()).get("/docs-json").expect(200);
    for (const path of [
      "/v1/simulations/defaults",
      "/v1/simulations/run",
      "/v1/simulations",
      "/v1/simulations/{id}",
      "/v1/goals",
      "/v1/goals/{id}",
    ]) {
      expect(body.paths[path]).toBeDefined();
    }
    const run = body.paths["/v1/simulations/run"].post;
    expect(run.requestBody.content["application/json"].schema).toEqual({
      $ref: "#/components/schemas/RunSimulationDto",
    });
    expect(run.responses["200"].content["application/json"].schema).toEqual({
      $ref: "#/components/schemas/SimulationRunDto_Output",
    });
    const kinds = (name: string) =>
      (body.components.schemas[name].oneOf as { properties: { kind: { enum: string[] } } }[]).map(
        (variant) => variant.properties.kind.enum[0],
      );
    for (const name of [
      "RunSimulationDto",
      "CreateSimulationDto",
      "SimulationRunDto_Output",
      "SavedSimulationDto_Output",
    ]) {
      expect(kinds(name)).toEqual(["retirement", "goal", "spending_cut"]);
    }
  });
});
