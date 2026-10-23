import type { INestApplication } from "@nestjs/common";
import Redis from "ioredis";
import request from "supertest";
import type { App } from "supertest/types";
import { InvestmentsService } from "@/modules/investments/investments.service";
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

  beforeAll(async () => {
    await clearDashboardCache();
    ({ app, auth } = await createTestApp());
  });

  afterAll(async () => {
    await app?.close();
    await clearDashboardCache();
    await users.cleanup();
  });

  /** Token do usuário (assinar é assíncrono; o `request` não pode ser aguardado antes do `.expect`). */
  const tokenFor = async (userId: string) => `Bearer ${await auth.sign({ sub: userId })}`;
  const get = (authorization: string) =>
    request(app.getHttpServer()).get("/v1/dashboard").set("Authorization", authorization);

  it("usuário novo: sem 500, blocos vazios e os do Open Finance como coming_soon", async () => {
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
      accounts: { data: null, reason: "coming_soon" },
      monthSpending: { data: null, reason: "coming_soon" },
      upcomingSubscriptions: { data: null, reason: "coming_soon" },
      connectBanks: { data: null, reason: "coming_soon" },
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
