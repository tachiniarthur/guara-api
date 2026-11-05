import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

/** Premissas fixas: o teste não depende das taxas de referência salvas no banco. */
const ASSUMPTIONS = { annualReturnPct: "10.00", annualInflationPct: "4.00" };

describe("simulador com gastos reais (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let rig: Awaited<ReturnType<typeof createSpendingRig>>;

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
    rig = await createSpendingRig();
  });

  afterAll(async () => {
    await app?.close();
    await rig?.close();
    await users.cleanup();
  });

  async function as(userId: string) {
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    const server = app.getHttpServer();
    return {
      get: (path: string) => request(server).get(path).set("Authorization", authorization),
      post: (path: string, body: object) =>
        request(server).post(path).set("Authorization", authorization).send(body),
    };
  }

  const cut = (input: object) => ({ kind: "spending_cut", input, assumptions: ASSUMPTIONS });

  it("sem conta conectada: sugestões vazias e a origem pede para conectar; valor à mão segue igual", async () => {
    const api = await as(await users.create());
    const suggestions = await api.get("/v1/simulations/spending-suggestions").expect(200);
    expect(suggestions.body).toEqual({ hasAccounts: false, categories: [], subscriptions: [] });
    await api
      .post(
        "/v1/simulations/run",
        cut({ months: 12, source: { type: "category", categoryId: "food" } }),
      )
      .expect(422);
    const manual = await api
      .post("/v1/simulations/run", cut({ monthlyAmountCents: 30_000, months: 12 }))
      .expect(200);
    expect(manual.body.input.source).toBeNull();
    expect(manual.body.sourceNote).toContain("Valor informado por você");
  });

  it("sugestões: médias dos 3 meses anteriores (iguais às das análises) e assinaturas", async () => {
    const userId = await users.create();
    await rig.seedAndSync(userId);
    const api = await as(userId);
    const suggestions = await api.get("/v1/simulations/spending-suggestions").expect(200);
    expect(suggestions.body.hasAccounts).toBe(true);

    const firstOfMonth = `${dayKeyInSaoPaulo(new Date()).slice(0, 7)}-01`;
    const totals = new Map<string, number>();
    for (let back = 3; back >= 1; back -= 1) {
      const month = addMonthsToDayKey(firstOfMonth, -back).slice(0, 7);
      const summary = await api.get(`/v1/insights/spending?month=${month}`).expect(200);
      for (const row of summary.body.categories as Array<{
        categoryId: string | null;
        spentCents: number;
      }>) {
        if (row.categoryId)
          totals.set(row.categoryId, (totals.get(row.categoryId) ?? 0) + row.spentCents);
      }
    }
    const categories = suggestions.body.categories as Array<{
      categoryId: string;
      monthlyAverageCents: number;
    }>;
    expect(categories.length).toBeGreaterThan(0);
    expect(categories.length).toBeLessThanOrEqual(5);
    for (const item of categories) {
      expect(item.monthlyAverageCents).toBe(Math.round((totals.get(item.categoryId) ?? 0) / 3));
    }
    const subscriptions = suggestions.body.subscriptions as Array<{
      name: string;
      monthlyAmountCents: number;
    }>;
    expect(subscriptions.map((item) => item.name)).toEqual(
      expect.arrayContaining(["Netflix", "Spotify"]),
    );
  });

  it("corte com a origem: mesmo resultado do valor informado, com a nota de onde veio", async () => {
    const userId = await users.create();
    await rig.seedAndSync(userId);
    const api = await as(userId);
    const suggestions = await api.get("/v1/simulations/spending-suggestions").expect(200);
    const food = (
      suggestions.body.categories as Array<{ categoryId: string; monthlyAverageCents: number }>
    ).find((item) => item.categoryId === "food")!;

    const fromCategory = await api
      .post(
        "/v1/simulations/run",
        cut({ months: 24, source: { type: "category", categoryId: "food" } }),
      )
      .expect(200);
    expect(fromCategory.body.input).toMatchObject({
      monthlyAmountCents: food.monthlyAverageCents,
      description: "Alimentação",
      source: { type: "category", id: "food", label: "Alimentação" },
    });
    expect(fromCategory.body.sourceNote).toBe(
      "Valor da média dos últimos 3 meses de Alimentação, pelos seus lançamentos.",
    );
    const manual = await api
      .post(
        "/v1/simulations/run",
        cut({ monthlyAmountCents: food.monthlyAverageCents, months: 24 }),
      )
      .expect(200);
    expect(fromCategory.body.result).toEqual(manual.body.result);

    const subscriptions = await api.get("/v1/subscriptions").expect(200);
    const netflix = (
      subscriptions.body.data as Array<{ id: string; name: string; monthlyAmountCents: number }>
    ).find((item) => item.name === "Netflix")!;
    const fromSubscription = await api
      .post(
        "/v1/simulations/run",
        cut({ months: 12, source: { type: "subscription", subscriptionId: netflix.id } }),
      )
      .expect(200);
    expect(fromSubscription.body.input.monthlyAmountCents).toBe(netflix.monthlyAmountCents);
    expect(fromSubscription.body.sourceNote).toContain("assinatura Netflix");

    // Validações: os dois juntos, nenhum, assinatura de outra conta (ou inexistente).
    await api
      .post(
        "/v1/simulations/run",
        cut({
          months: 12,
          monthlyAmountCents: 1,
          source: { type: "category", categoryId: "food" },
        }),
      )
      .expect(422);
    await api.post("/v1/simulations/run", cut({ months: 12 })).expect(422);
    await api
      .post(
        "/v1/simulations/run",
        cut({
          months: 12,
          source: { type: "subscription", subscriptionId: "00000000-0000-4000-8000-000000000000" },
        }),
      )
      .expect(404);

    // Salva com a origem: a simulação salva guarda o valor e a nota.
    const saved = await api
      .post("/v1/simulations", {
        name: "Menos comida fora",
        ...cut({ months: 24, source: { type: "category", categoryId: "food" } }),
      })
      .expect(201);
    const loaded = await api.get(`/v1/simulations/${saved.body.id}`).expect(200);
    expect(loaded.body.input.source).toEqual({
      type: "category",
      id: "food",
      label: "Alimentação",
    });
    expect(loaded.body.sourceNote).toContain("Alimentação");
  });
});
