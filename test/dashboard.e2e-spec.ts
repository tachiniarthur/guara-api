import type { INestApplication } from "@nestjs/common";
import Redis from "ioredis";
import request from "supertest";
import type { App } from "supertest/types";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

async function clearDashboardCache() {
  const redis = new Redis(process.env.REDIS_URL!);
  try {
    const keys = await redis.keys("guara:dashboard:*");
    if (keys.length > 0) await redis.del(...keys);
  } finally {
    await redis.quit();
  }
}

describe("painel (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let rig: Awaited<ReturnType<typeof createSpendingRig>>;

  beforeAll(async () => {
    await clearDashboardCache();
    ({ app, auth } = await createTestApp());
    rig = await createSpendingRig();
  });

  afterAll(async () => {
    await app?.close();
    await rig?.close();
    await clearDashboardCache();
    await users.cleanup();
  });

  /** Token do usuário (assinar é assíncrono; o `request` não pode ser aguardado antes do `.expect`). */
  const tokenFor = async (userId: string) => `Bearer ${await auth.sign({ sub: userId })}`;
  const get = (authorization: string) =>
    request(app.getHttpServer()).get("/v1/dashboard").set("Authorization", authorization);

  it("usuário novo: sem 500, blocos vazios e contas e gasto como not_connected", async () => {
    const response = await get(await tokenFor(await users.create())).expect(200);
    expect(response.body).toMatchObject({
      netWorth: {
        data: {
          investedCents: 0,
          belongingsNetCents: 0,
          accountsCents: null,
          totalCents: 0,
          investmentsMonthChangeCents: null,
        },
        reason: null,
      },
      accounts: { data: null, reason: "not_connected" },
      monthSpending: { data: null, reason: "not_connected" },
      upcomingSubscriptions: {
        data: { activeCount: 0, monthlyTotalCents: 0, items: [] },
        reason: null,
      },
      connectBanks: {
        data: { connected: 0, needsAttention: 0, nextConsentExpiresAt: null, lastSyncedAt: null },
        reason: null,
      },
      goals: { data: { count: 0, achieved: 0, items: [] }, reason: null },
      priceAlerts: { data: { activeCount: 0, nearTarget: [] }, reason: null },
      notifications: { data: { unreadCount: 0 }, reason: null },
    });
  });

  it("com dados: bens entram no patrimônio e no cache por 60 s", async () => {
    const userId = await users.create();
    const authorization = await tokenFor(userId);
    await request(app.getHttpServer())
      .post("/v1/belongings")
      .set("Authorization", authorization)
      .send({ kind: "real_estate", name: "Casa", valueCents: 50_000_000, debtCents: 20_000_000 })
      .expect(201);

    const first = await get(authorization).expect(200);
    expect(first.body.netWorth.data).toMatchObject({
      belongingsNetCents: 30_000_000,
      totalCents: 30_000_000,
    });

    // Dentro dos 60 s o painel vem do cache (mesmo generatedAt).
    const second = await get(authorization).expect(200);
    expect(second.body.generatedAt).toBe(first.body.generatedAt);
  });

  it("com o seed do C1: contas, gasto contra o teto total, assinaturas e conexões", async () => {
    const userId = await users.create();
    const authorization = await tokenFor(userId);
    await rig.seedAndSync(userId);
    const server = app.getHttpServer();
    const budget = await request(server)
      .post("/v1/budgets")
      .set("Authorization", authorization)
      .send({ categoryId: null, limitCents: 1_000_000 })
      .expect(201);
    const [spending, budgets, subscriptions] = await Promise.all([
      request(server).get("/v1/insights/spending").set("Authorization", authorization),
      request(server).get("/v1/budgets/summary").set("Authorization", authorization),
      request(server).get("/v1/subscriptions").set("Authorization", authorization),
    ]);

    const { body } = await get(authorization).expect(200);
    const accounts = body.accounts.data as {
      totalCents: number;
      items: Array<{ type: string }>;
    };
    expect(body.accounts.reason).toBeNull();
    expect(accounts.items.map((item) => item.type)).toEqual(
      expect.arrayContaining(["checking", "credit_card"]),
    );
    expect(body.netWorth.data).toMatchObject({
      accountsCents: accounts.totalCents,
      totalCents: accounts.totalCents,
    });

    // Mesmos números das rotas de cada etapa.
    const total = (budgets.body as { items: Array<Record<string, unknown>> }).items[0]!;
    expect(body.monthSpending).toEqual({
      data: {
        month: spending.body.month,
        spentCents: spending.body.spentCents,
        budget: {
          id: budget.body.id,
          limitCents: 1_000_000,
          remainingCents: total.remainingCents,
          usedPct: total.usedPct,
          projectedCents: total.projectedCents,
          status: total.status,
        },
      },
      reason: null,
    });
    const active = (subscriptions.body.data as Array<{ status: string }>).filter(
      (item) => item.status === "active",
    );
    expect(body.upcomingSubscriptions.data).toMatchObject({
      activeCount: active.length,
      monthlyTotalCents: subscriptions.body.monthlyTotalCents,
    });
    const upcoming = body.upcomingSubscriptions.data.items as Array<{ nextChargeOn: string }>;
    expect(upcoming.length).toBeGreaterThan(0);
    expect(upcoming.map((item) => item.nextChargeOn)).toEqual(
      upcoming.map((item) => item.nextChargeOn).sort(),
    );
    expect(body.connectBanks.data).toMatchObject({ connected: 1, needsAttention: 0 });
  });

  it("um bloco que falha não derruba os outros", async () => {
    const userId = await users.create();
    const investments = app.get(InvestmentsService);
    const spy = jest
      .spyOn(investments, "summary")
      .mockRejectedValueOnce(new Error("falha simulada"));
    try {
      const response = await get(await tokenFor(userId)).expect(200);
      expect(response.body.netWorth).toEqual({ data: null, reason: "unavailable" });
      expect(response.body.notifications.reason).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it("exige login", async () => {
    await request(app.getHttpServer()).get("/v1/dashboard").expect(401);
  });
});
