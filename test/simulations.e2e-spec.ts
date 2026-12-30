import request from "supertest";
import type { SimulationRun } from "@/shared/schemas";
import {
  addPosition,
  cdbPosition,
  createSimulationsEnvironment,
  issuePaths,
  SIMULATIONS_NOW,
  type SimulationsEnvironment,
} from "./utils/simulations";

const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;

type Run<K extends SimulationRun["kind"]> = Extract<SimulationRun, { kind: K }>;

const userAssumptions = { annualReturnPct: "10", annualInflationPct: "4" };

const goalRun = {
  kind: "goal",
  input: { targetCents: 10_000_000, months: 60, initialCents: 1_000_000 },
};

describe("simulador (e2e)", () => {
  let env: SimulationsEnvironment;

  beforeAll(async () => {
    env = await createSimulationsEnvironment();
  });

  afterAll(() => env?.close());

  const as = (userId: string) => env.as(userId);

  describe("taxas de referência", () => {
    it("sem taxa salva: null nos padrões e 422 sem premissas do usuário", async () => {
      const api = await as(await env.users.create());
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
      const userId = await env.users.create();
      const api = await as(userId);
      await expect(env.jobs.syncReferenceRates(new Date())).resolves.toEqual({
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
      jest.setSystemTime(SIMULATIONS_NOW.getTime() + THREE_DAYS);
      env.fake.setDown(true);
      try {
        // Token novo: o de antes já venceu no relógio adiantado.
        const later = await as(userId);
        await expect(env.jobs.syncReferenceRates(new Date())).rejects.toThrow(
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
        env.fake.setDown(false);
        jest.setSystemTime(SIMULATIONS_NOW);
      }
    });
  });

  describe("simulador", () => {
    beforeAll(async () => {
      await env.jobs.syncReferenceRates(new Date());
    });

    it("aposentadoria parte da carteira e mostra valores nominais e de hoje", async () => {
      const api = await as(await env.users.create());
      await addPosition(api, cdbPosition);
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
      const api = await as(await env.users.create());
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
      const api = await as(await env.users.create());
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
      const owner = await as(await env.users.create());
      const other = await as(await env.users.create());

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

  it("OpenAPI descreve as rotas novas, inclusive as uniões por kind", async () => {
    const { body } = await request(env.app.getHttpServer()).get("/docs-json").expect(200);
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
