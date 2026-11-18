import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

const goalRun = {
  kind: "goal",
  input: { targetCents: 10_000_000, months: 60, initialCents: 1_000_000 },
  assumptions: { annualReturnPct: "10", annualInflationPct: "4" },
};

describe("planos e limites (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let rig: Awaited<ReturnType<typeof createSpendingRig>>;
  const today = dayKeyInSaoPaulo(new Date());
  const month = today.slice(0, 7);
  const lastMonth = addMonthsToDayKey(`${month}-01`, -1).slice(0, 7);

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
      put: (path: string, body: object) =>
        request(server).put(path).set("Authorization", authorization).send(body),
    };
  }

  it("catálogo: Básico, Plus e Pro, com preço e limites; exige login", async () => {
    await request(app.getHttpServer()).get("/v1/plans").expect(401);
    const api = await as(await users.create({ plan: null }));
    const plans = (await api.get("/v1/plans").expect(200)).body.data as { id: string }[];
    expect(plans.map((plan) => plan.id)).toEqual(["basic", "plus", "pro"]);
    expect(plans[0]).toMatchObject({
      name: "Básico",
      monthlyPriceCents: 1790,
      annualPriceCents: 19332,
      pricing: {
        monthly: { priceCents: 1790 },
        annual: { totalCents: 19332, perMonthCents: 1611, savingsCents: 2148, discountPercent: 10 },
      },
      support: ["email"],
      limits: { bankConnections: 1, aiQuestionsPerMonth: 20, budgets: 2, exports: false },
    });
  });

  it("sem plano: 402 SUBSCRIPTION_REQUIRED, menos perfil, planos, avisos e exclusão", async () => {
    const userId = await users.create({ plan: null });
    const api = await as(userId);
    const blocked = await api.get("/v1/budgets").expect(402);
    expect(blocked.body.error.code).toBe("SUBSCRIPTION_REQUIRED");
    await api.get("/v1/chat/conversations").expect(402);
    await api.get("/v1/me").expect(200);
    await api.get("/v1/onboarding").expect(200);
    await api.get("/v1/notifications").expect(200);
    await api.get("/v1/me/notification-settings").expect(200);
    expect((await api.get("/v1/me/plan").expect(200)).body).toEqual({
      plan: null,
      subscription: null,
      usage: null,
    });

    // Período vencido é o mesmo que não ter plano.
    await users.setPlan(userId, "pro");
    await users.sql`
      update public.plan_subscriptions
      set status = 'canceled', source = 'app_store', current_period_end = now() - interval '1 minute'
      where user_id = ${userId}
    `;
    await api.get("/v1/budgets").expect(402);
  });

  it("Básico: tetos, 2 metas, página do ativo, exportação e simulação no limite", async () => {
    const userId = await users.create({ plan: "basic" });
    const api = await as(userId);

    await api.post("/v1/budgets", { categoryId: null, limitCents: 500_000 }).expect(201);
    await api.post("/v1/budgets", { categoryId: "food", limitCents: 100_000 }).expect(201);
    const third = await api.post("/v1/budgets", { categoryId: "leisure", limitCents: 50_000 });
    expect(third.status).toBe(403);
    expect(third.body.error).toMatchObject({
      code: "PLAN_LIMIT_REACHED",
      details: { feature: "budgets", limit: 2 },
    });

    // Metas: 2 no Básico (4 no Plus, 8 no Pro); a terceira esbarra no limite.
    const goal = {
      name: "Reserva",
      targetCents: 1_000_000,
      targetDate: "2030-01-01",
      progressSource: "manual",
    };
    await api.post("/v1/goals", goal).expect(201);
    await api.post("/v1/goals", { ...goal, name: "Viagem" }).expect(201);
    const thirdGoal = await api.post("/v1/goals", { ...goal, name: "Carro" });
    expect(thirdGoal.status).toBe(403);
    expect(thirdGoal.body.error).toMatchObject({
      code: "PLAN_LIMIT_REACHED",
      details: { feature: "goals", limit: 2 },
    });
    await api.post("/v1/simulations", { ...goalRun, name: "Casa" }).expect(403);
    await api.get("/v1/market/assets/PETR4").expect(403);
    await api.get("/v1/market/assets/PETR4/history").expect(403);

    const exported = await api
      .post("/v1/reports/exports", { type: "portfolio", format: "csv" })
      .expect(403);
    expect(exported.body.error.details).toEqual({ feature: "exports" });

    await api.post("/v1/simulations/run", goalRun).expect(200);
    const second = await api.post("/v1/simulations/run", goalRun).expect(403);
    expect(second.body.error.details).toEqual({ feature: "simulation_runs", limit: 1 });
    // Entrada inválida não gasta a simulação do mês (e aqui nem chega ao limite).
    await api.post("/v1/simulations/run", { kind: "goal", input: {} }).expect(422);

    // A escolha de assistentes saiu do plano: o chat é só o Lobo Guará.
    await api.put("/v1/me/plan/assistants", { assistants: ["guara"] }).expect(404);
    const mine = await api.get("/v1/me/plan").expect(200);
    expect(mine.body).not.toHaveProperty("assistants");
    expect(mine.body.plan.limits).not.toHaveProperty("specialists");
    expect(mine.body).toMatchObject({
      plan: { id: "basic" },
      subscription: { status: "active", currentPeriodEnd: null },
      usage: {
        month,
        aiQuestions: { used: 0, limit: 20 },
        simulationRuns: { used: 1, limit: 1 },
      },
    });

    // Plano maior: os mesmos recursos liberam.
    await users.setPlan(userId, "pro");
    await api.post("/v1/budgets", { categoryId: "leisure", limitCents: 50_000 }).expect(201);
    await api.post("/v1/goals", { ...goal, name: "Carro" }).expect(201);
    await api.post("/v1/simulations/run", goalRun).expect(200);
  });

  it("histórico: Básico só o mês atual no relatório e 3 meses de lançamentos; Plus 12", async () => {
    const userId = await users.create({ plan: "basic" });
    await rig.seed(userId);
    const api = await as(userId);
    const start = addMonthsToDayKey(`${month}-01`, -2);

    await api.get(`/v1/insights/spending?month=${month}`).expect(200);
    const old = await api.get(`/v1/insights/spending?month=${lastMonth}`).expect(403);
    expect(old.body.error.details).toEqual({ feature: "reports" });
    const monthly = await api.get("/v1/insights/spending/monthly?months=12").expect(200);
    expect(monthly.body.months).toHaveLength(3);

    const from = addMonthsToDayKey(today, -6);
    const listed = await api.get(`/v1/transactions?from=${from}&limit=100`).expect(200);
    const days = (listed.body.data as { occurredOn: string }[]).map((t) => t.occurredOn);
    expect(days.length).toBeGreaterThan(0);
    expect(days.every((day) => day >= start)).toBe(true);
    const [counted] = await users.sql<{ older: number }[]>`
      select count(*)::int as older from public.transactions
      where user_id = ${userId} and occurred_on < ${start}
    `;
    expect(counted!.older).toBeGreaterThan(0);

    await users.setPlan(userId, "plus");
    await api.get(`/v1/insights/spending?month=${lastMonth}`).expect(200);
    const tooOld = addMonthsToDayKey(`${month}-01`, -12).slice(0, 7);
    const history = await api.get(`/v1/insights/spending?month=${tooOld}`).expect(403);
    expect(history.body.error.details).toEqual({ feature: "history", limit: 12 });
  });

  it("cópia completa dos dados (LGPD) vale no Básico", async () => {
    const api = await as(await users.create({ plan: "basic" }));
    await api.post("/v1/reports/exports", { type: "full_export", format: "json" }).expect(202);
  });
});

describe("ativar plano sem pagamento, só no ambiente de teste (e2e)", () => {
  const users = createUserFactory();
  const original = { ...process.env };
  // Cada app de teste tem o próprio par de chaves do JWT.
  type TestApp = Awaited<ReturnType<typeof createTestApp>>;
  let off: TestApp;
  let on: TestApp;

  beforeAll(async () => {
    off = await createTestApp();
    process.env.ALLOW_PLAN_SELF_SERVICE = "true";
    on = await createTestApp();
    process.env = original;
  });

  afterAll(async () => {
    await off?.app.close();
    await on?.app.close();
    await users.cleanup();
  });

  const bearer = async ({ auth }: TestApp, userId: string) =>
    `Bearer ${await auth.sign({ sub: userId })}`;
  const post = async (target: TestApp, userId: string, body: object) =>
    request(target.app.getHttpServer() as App)
      .post("/v1/me/plan")
      .set("Authorization", await bearer(target, userId))
      .send(body);

  it("desligado (como em produção): 403 e o usuário continua sem plano", async () => {
    const userId = await users.create({ plan: null });
    const res = await post(off, userId, { planId: "plus" });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
    const [row] =
      await users.sql`select 1 from public.plan_subscriptions where user_id = ${userId}`;
    expect(row).toBeUndefined();
  });

  it("ligado: assina no anual e troca para o mensal", async () => {
    const userId = await users.create({ plan: null });
    const annual = await post(on, userId, { planId: "plus", billingPeriod: "annual" });
    expect(annual.status).toBe(200);
    expect(annual.body.subscription).toMatchObject({
      billingPeriod: "annual",
      pendingBillingPeriod: null,
      endsAt: null,
    });
    const change = async (billingPeriod: string) =>
      request(on.app.getHttpServer() as App)
        .put("/v1/me/plan/billing-period")
        .set("Authorization", await bearer(on, userId))
        .send({ billingPeriod });
    const monthly = await change("monthly");
    expect(monthly.status).toBe(200);
    expect(monthly.body.subscription.billingPeriod).toBe("monthly");
    expect((await change("semestral")).status).toBe(422);
  });

  it("ligado: quem não tem plano escolhe e passa a usar; trocar de plano também vale", async () => {
    const userId = await users.create({ plan: null });
    const res = await post(on, userId, { planId: "plus" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      plan: { id: "plus" },
      subscription: { status: "active", currentPeriodEnd: null },
    });
    await request(on.app.getHttpServer() as App)
      .get("/v1/budgets")
      .set("Authorization", await bearer(on, userId))
      .expect(200);

    expect((await post(on, userId, { planId: "basic" })).body.plan.id).toBe("basic");
    expect((await post(on, userId, { planId: "private" })).status).toBe(422);
  });
});
