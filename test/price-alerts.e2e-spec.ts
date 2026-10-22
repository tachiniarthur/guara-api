import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import Redis from "ioredis";
import request from "supertest";
import type { App } from "supertest/types";
import { HTTP_FETCH } from "@/integrations";
import { MarketJobsService } from "@/modules/market/market-jobs.service";
import { QuotedSymbolsRegistry } from "@/modules/market/quoted-symbols.registry";
import { PriceAlertsChecker } from "@/modules/price-alerts/price-alerts.checker";
import { WorkerModule } from "@/worker.module";
import { fixtureFetch } from "./utils/fixture-fetch";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

/** Terça, 11h em São Paulo: pregão aberto. PETR4 na fonte falsa: R$ 58,00. */
const NOW = new Date("2026-10-20T14:00:00Z");

const CATALOG = [
  { symbol: "PETR4", name: "PETROBRAS PN", assetType: "stock" },
  // No catálogo, mas a fonte falsa não tem cotação dele.
  { symbol: "KNRI11", name: "KINEA RENDA IMOBILIARIA", assetType: "fii" },
];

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

describe("alertas de preço (e2e)", () => {
  const users = createUserFactory();
  const fake = fixtureFetch();
  const createdCatalog: string[] = [];
  let app: INestApplication<App>;
  let auth: TestAuth;
  let worker: INestApplicationContext;

  beforeAll(async () => {
    freezeClock(NOW);
    for (const asset of CATALOG) {
      const rows = await users.sql`
        insert into public.asset_catalog (symbol, name, asset_type, last_synced_at)
        values (${asset.symbol}, ${asset.name}, ${asset.assetType}, now())
        on conflict (symbol) do nothing
        returning symbol
      `;
      if (rows.length > 0) createdCatalog.push(asset.symbol);
    }
    await clearMarketCache();
    ({ app, auth } = await createTestApp([[HTTP_FETCH, fake.fetchFn]]));
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(HTTP_FETCH)
      .useValue(fake.fetchFn)
      .compile();
    worker = await moduleRef.createNestApplication({ logger: ["error"] }).init();
  });

  afterAll(async () => {
    jest.useRealTimers();
    await app?.close();
    await worker?.close();
    if (createdCatalog.length > 0) {
      await users.sql`delete from public.asset_catalog where symbol in ${users.sql(createdCatalog)}`;
    }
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

  it("cria com preço atual e distância; recusa condição já satisfeita", async () => {
    const api = await as(await users.create());

    const buy = await api
      .post("/v1/price-alerts", { symbol: "petr4", direction: "buy", targetPriceCents: 5000 })
      .expect(201);
    expect(buy.body).toMatchObject({
      symbol: "PETR4",
      assetName: "PETROBRAS PN",
      direction: "buy",
      targetPriceCents: 5000,
      status: "active",
      currentPriceCents: 5800,
      distanceCents: -800,
      distancePct: "-13.79",
      triggeredAt: null,
    });

    const metBuy = await api
      .post("/v1/price-alerts", { symbol: "PETR4", direction: "buy", targetPriceCents: 5800 })
      .expect(422);
    expect(metBuy.body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      message:
        "O preço atual de PETR4 (R$ 58,00) já está igual ou abaixo do seu alvo de compra " +
        "(R$ 58,00). Escolha um alvo menor que o preço atual.",
    });
    const metSell = await api
      .post("/v1/price-alerts", { symbol: "PETR4", direction: "sell", targetPriceCents: 5000 })
      .expect(422);
    expect(metSell.body.error.message).toBe(
      "O preço atual de PETR4 (R$ 58,00) já está igual ou acima do seu alvo de venda " +
        "(R$ 50,00). Escolha um alvo maior que o preço atual.",
    );

    const sell = await api
      .post("/v1/price-alerts", { symbol: "PETR4", direction: "sell", targetPriceCents: 6380 })
      .expect(201);
    expect(sell.body).toMatchObject({ distanceCents: 580, distancePct: "10.00" });

    // Sem cotação no momento: aceita.
    const noQuote = await api
      .post("/v1/price-alerts", { symbol: "KNRI11", direction: "buy", targetPriceCents: 1 })
      .expect(201);
    expect(noQuote.body).toMatchObject({
      currentPriceCents: null,
      distanceCents: null,
      distancePct: null,
    });

    await api
      .post("/v1/price-alerts", { symbol: "XPTO3", direction: "buy", targetPriceCents: 1 })
      .expect(422);
    await api
      .post("/v1/price-alerts", { symbol: "PETR4", direction: "hold", targetPriceCents: 1 })
      .expect(422);
    await api
      .post("/v1/price-alerts", { symbol: "PETR4", direction: "buy", targetPriceCents: 0 })
      .expect(422);

    const list = await api.get("/v1/price-alerts").expect(200);
    expect(list.body).toMatchObject({ limit: null, activeCount: 3 });
    expect(list.body.data).toHaveLength(3);

    const edited = await api
      .patch(`/v1/price-alerts/${buy.body.id}`, { targetPriceCents: 5500 })
      .expect(200);
    expect(edited.body).toMatchObject({ targetPriceCents: 5500, distanceCents: -300 });
    await api.patch(`/v1/price-alerts/${buy.body.id}`, { targetPriceCents: 6000 }).expect(422);

    const other = await as(await users.create());
    await other.get(`/v1/price-alerts/${buy.body.id}`).expect(404);
    await other.patch(`/v1/price-alerts/${buy.body.id}`, { targetPriceCents: 1 }).expect(404);
    await other.delete(`/v1/price-alerts/${buy.body.id}`).expect(404);
    expect((await other.get("/v1/price-alerts").expect(200)).body.data).toEqual([]);

    await api.delete(`/v1/price-alerts/${noQuote.body.id}`).expect(204);
    await api.get(`/v1/price-alerts/${noQuote.body.id}`).expect(404);
  });

  it("refresh-quotes dispara o alerta uma vez, muda o status e notifica", async () => {
    const userId = await users.create();
    const api = await as(userId);
    const { body: pending } = await api
      .post("/v1/price-alerts", { symbol: "PETR4", direction: "buy", targetPriceCents: 5000 })
      .expect(201);
    // Condição atendida pelo preço novo: grava direto (como se o preço tivesse caído depois).
    const [met] = await users.sql<{ id: string }[]>`
      insert into public.price_alerts (user_id, symbol, direction, target_price_cents)
      values (${userId}, 'PETR4', 'buy', 6000)
      returning id
    `;

    await expect(worker.get(QuotedSymbolsRegistry).collect()).resolves.toContain("PETR4");
    const jobs = worker.get(MarketJobsService);
    await jobs.refreshTrackedQuotes(NOW);

    const fired = await api.get(`/v1/price-alerts/${met!.id}`).expect(200);
    expect(fired.body).toMatchObject({
      status: "triggered",
      triggeredPriceCents: 5800,
      triggeredAt: expect.any(String),
    });
    expect((await api.get(`/v1/price-alerts/${pending.id}`).expect(200)).body.status).toBe(
      "active",
    );
    const triggered = await api.get("/v1/price-alerts?status=triggered").expect(200);
    expect((triggered.body.data as { id: string }[]).map((a) => a.id)).toEqual([met!.id]);

    const inbox = await api.get("/v1/notifications").expect(200);
    expect(inbox.body.data).toEqual([
      expect.objectContaining({
        type: "price_alert_triggered",
        title: "PETR4 chegou ao seu preço de compra",
        data: {
          alertId: met!.id,
          symbol: "PETR4",
          direction: "buy",
          targetPriceCents: 6000,
          priceCents: 5800,
        },
      }),
    ]);

    // Outra rodada não dispara de novo.
    await jobs.refreshTrackedQuotes(NOW);
    expect((await api.get("/v1/notifications").expect(200)).body.data).toHaveLength(1);

    await api.patch(`/v1/price-alerts/${met!.id}`, { targetPriceCents: 4000 }).expect(409);
  });

  it("disparos concorrentes do mesmo alerta: só um ganha", async () => {
    const userId = await users.create();
    const [alert] = await users.sql<{ id: string }[]>`
      insert into public.price_alerts (user_id, symbol, direction, target_price_cents)
      values (${userId}, 'PETR4', 'sell', 5000)
      returning id
    `;
    const checker = worker.get(PriceAlertsChecker);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => checker.trigger(userId, alert!.id, 5800, NOW)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    const rows = await users.sql<{ count: string }[]>`
      select count(*) from public.notifications
      where user_id = ${userId} and dedupe_key = ${`price-alert:${alert!.id}`}
    `;
    expect(Number(rows[0]!.count)).toBe(1);
  });

  it("pelo papel authenticated (PostgREST), status e disparo não são graváveis", async () => {
    const userId = await users.create();
    const asUser = (statement: (tx: typeof users.sql) => Promise<unknown>) =>
      users.sql
        .begin(async (tx) => {
          await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
          await tx`set local role authenticated`;
          await statement(tx as unknown as typeof users.sql);
          return "ok";
        })
        .catch((error: { code: string }) => error.code);

    await expect(
      asUser(
        (tx) => tx`
          insert into public.price_alerts (user_id, symbol, direction, target_price_cents, status,
            triggered_at, triggered_price_cents)
          values (${userId}, 'PETR4', 'buy', 100, 'triggered', now(), 100)
        `,
      ),
    ).resolves.toBe("42501");

    const [own] = await users.sql<{ id: string }[]>`
      insert into public.price_alerts (user_id, symbol, direction, target_price_cents)
      values (${userId}, 'PETR4', 'buy', 100)
      returning id
    `;
    await expect(
      asUser(
        (tx) =>
          tx`update public.price_alerts set status = 'triggered', triggered_at = now(), triggered_price_cents = 1 where id = ${own!.id}`,
      ),
    ).resolves.toBe("42501");
    await expect(
      asUser((tx) => tx`update public.price_alerts set symbol = 'VALE3' where id = ${own!.id}`),
    ).resolves.toBe("42501");
    await expect(
      asUser(
        (tx) => tx`update public.price_alerts set target_price_cents = 200 where id = ${own!.id}`,
      ),
    ).resolves.toBe("ok");

    // O worker (conexão de serviço) continua disparando.
    await expect(worker.get(PriceAlertsChecker).trigger(userId, own!.id, 150, NOW)).resolves.toBe(
      true,
    );
  });
});
