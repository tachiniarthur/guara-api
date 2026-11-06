import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { QueueEvents, Queue } from "bullmq";
import Redis from "ioredis";
import request from "supertest";
import type { App } from "supertest/types";
import { AppConfig } from "@/config";
import { MarketJob, QueueName } from "@/infra/queue";
import { HTTP_FETCH } from "@/integrations";
import { MarketJobsService } from "@/modules/market/market-jobs.service";
import { QuotedSymbolsRegistry } from "@/modules/market/quoted-symbols.registry";
import type { QuoteSnapshot } from "@/modules/market/quotes.service";
import { WorkerModule } from "@/worker.module";
import { snapshotCatalog } from "./utils/catalog";
import { FIXTURE_CATALOG_SYMBOLS, fixtureFetch } from "./utils/fixture-fetch";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

/** Terça, 11h em São Paulo: pregão aberto. */
const SESSION = new Date("2026-10-20T14:00:00Z");
/** Terça, 21h em São Paulo. */
const NIGHT = new Date("2026-10-21T00:00:00Z");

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

/** Apaga chaves do cache de mercado (padrão do `KEYS`, ex.: "guara:market:*"). */
async function clearMarketCache(pattern = "guara:market:*") {
  const redis = new Redis(process.env.REDIS_URL!);
  try {
    const keys = await redis.keys(pattern);
    if (keys.length > 0) await redis.del(...keys);
  } finally {
    await redis.quit();
  }
}

describe("mercado (e2e)", () => {
  const users = createUserFactory();
  const fake = fixtureFetch();
  let catalog: Awaited<ReturnType<typeof snapshotCatalog>> | undefined;
  let worker: INestApplicationContext;
  let app: INestApplication<App>;
  let auth: TestAuth;
  let token: string;

  beforeAll(async () => {
    // A sincronização regrava essas linhas; no fim, o catálogo volta ao que era.
    catalog = await snapshotCatalog(users.sql, FIXTURE_CATALOG_SYMBOLS);
    await clearMarketCache();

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
    await catalog?.restore();
    await clearMarketCache();
    await users.cleanup();
  });

  describe("worker", () => {
    it("sync-asset-catalog grava o catálogo pela fila", async () => {
      const connection = { url: worker.get(AppConfig).get("REDIS_URL") };
      const queue = new Queue(QueueName.MARKET, { connection, prefix: "guara" });
      const events = new QueueEvents(QueueName.MARKET, { connection, prefix: "guara" });
      await events.waitUntilReady();
      try {
        const job = await queue.add(MarketJob.SYNC_ASSET_CATALOG, {});
        await expect(job.waitUntilFinished(events, 10_000)).resolves.toMatchObject({
          upserted: FIXTURE_CATALOG_SYMBOLS.length,
        });
      } finally {
        await events.close();
        await queue.close();
      }

      const rows = await users.sql<{ symbol: string; asset_type: string; is_active: boolean }[]>`
        select symbol, asset_type, is_active from public.asset_catalog
        where symbol in ${users.sql(FIXTURE_CATALOG_SYMBOLS)} order by symbol
      `;
      expect(rows.map((row) => [row.symbol, row.asset_type, row.is_active])).toEqual([
        ["^BVSP", "index", true],
        ["BOVA11", "etf", true],
        ["ITUB4", "stock", true],
        ["KNRI11", "fii", true],
        ["PETR3", "stock", true],
        ["PETR4", "stock", true],
        ["RECV3", "stock", true],
        ["TAEE11", "unit", false],
      ]);
    });

    it("refresh-quotes atualiza os tickers registrados e avisa os ouvintes, só no pregão", async () => {
      const registry = worker.get(QuotedSymbolsRegistry);
      // O banco local pode ter posições e alertas de outros usuários (ex.: o seed): conta a partir deles.
      const baseline = await registry.collect();
      const received: Array<Map<string, QuoteSnapshot | null>> = [];
      registry.registerSource("e2e", () => Promise.resolve(["petr4", "NOPE3", "TAEE11"]));
      registry.onQuotesRefreshed("e2e", (quotes) => {
        received.push(quotes);
        return Promise.resolve();
      });
      const jobs = worker.get(MarketJobsService);

      const tracked = new Set([...baseline, "PETR4", "NOPE3", "TAEE11"]);
      const [counted] = await users.sql<{ active: number }[]>`
        select count(*)::int as active from public.asset_catalog
        where symbol in ${users.sql([...tracked])} and is_active
      `;
      // NOPE3 não está no catálogo e TAEE11 está inativo: dos três, só PETR4 vai para a fonte.
      await expect(jobs.refreshTrackedQuotes(SESSION)).resolves.toEqual({
        tracked: tracked.size,
        refreshed: counted!.active,
      });
      expect(received[0]!.get("PETR4")).toMatchObject({ priceCents: 5800 });

      const before = fake.callsTo("/v2/stocks/quote").length;
      await expect(jobs.refreshTrackedQuotes(NIGHT)).resolves.toEqual({
        tracked: tracked.size,
        refreshed: 0,
      });
      expect(fake.callsTo("/v2/stocks/quote")).toHaveLength(before);
      expect(received).toHaveLength(1);
    });
  });

  describe("HTTP (plano free)", () => {
    beforeAll(async () => {
      freezeClock(SESSION);
      await clearMarketCache();
      ({ app, auth } = await createTestApp([[HTTP_FETCH, fake.fetchFn]]));
      token = await auth.sign({ sub: await users.create() });
    });

    const get = (path: string) =>
      request(app.getHttpServer()).get(`/v1/market${path}`).set("Authorization", `Bearer ${token}`);

    it("exige login", async () => {
      await request(app.getHttpServer()).get("/v1/market/assets?q=petr").expect(401);
    });

    it("busca por ticker (exato primeiro, depois prefixo) e por nome", async () => {
      const exact = await get("/assets?q=petr4").expect(200);
      expect((exact.body as { data: { symbol: string }[] }).data[0]!.symbol).toBe("PETR4");

      const prefix = await get("/assets?q=PETR").expect(200);
      const symbols = (prefix.body as { data: { symbol: string }[] }).data.map((a) => a.symbol);
      expect(symbols.slice(0, 2)).toEqual(["PETR3", "PETR4"]);
      expect(symbols).toContain("RECV3"); // "PETROREC..." no nome

      const fii = await get("/assets?q=kinea&type=fii").expect(200);
      expect(fii.body).toEqual({
        data: [
          {
            symbol: "KNRI11",
            name: "KINEA RENDA IMOBILIÁRIA FDO INV IMOB",
            longName: null,
            assetType: "fii",
            sector: "Miscellaneous",
            logoUrl: "https://icons.brapi.dev/icons/KNRI11.svg",
            currency: "BRL",
          },
        ],
      });

      // Inativo não aparece; curinga do LIKE é texto literal.
      await get("/assets?q=TAEE").expect(200, { data: [] });
      await get("/assets?q=%25").expect(200, { data: [] });
    });

    it("cotações: uma por ticker pedido, com cache", async () => {
      const response = await get("/quotes?symbols=PETR4,petr4,NOPE3").expect(200);
      expect(response.body).toEqual({
        marketOpen: true,
        data: [
          {
            symbol: "PETR4",
            priceCents: 5800,
            previousCloseCents: 5968,
            changePercent: "-2.82",
            dayHighCents: 5930,
            dayLowCents: 5795,
            week52HighCents: 5968,
            week52LowCents: 2947,
            quotedAt: "2026-10-20T12:38:30.000Z",
            fetchedAt: expect.any(String) as string,
          },
          {
            symbol: "NOPE3",
            priceCents: null,
            previousCloseCents: null,
            changePercent: null,
            dayHighCents: null,
            dayLowCents: null,
            week52HighCents: null,
            week52LowCents: null,
            quotedAt: null,
            fetchedAt: null,
          },
        ],
      });

      const before = fake.callsTo("/v2/stocks/quote").length;
      await get("/quotes?symbols=PETR4").expect(200);
      expect(fake.callsTo("/v2/stocks/quote")).toHaveLength(before);
    });

    it("cotações: valida a lista", async () => {
      await get("/quotes?symbols=").expect(422);
      const many = Array.from({ length: 21 }, (_, i) => `ABCD${i}`).join(",");
      await get(`/quotes?symbols=${many}`).expect(422);
      await get("/quotes?symbols=PETR4;DROP").expect(422);
    });

    it("histórico: limitado ao plano, em ordem cronológica", async () => {
      const response = await get("/assets/PETR4/history?range=1y").expect(200);
      expect(response.body).toEqual({
        symbol: "PETR4",
        requestedRange: "1y",
        range: "3mo",
        limitedByPlan: true,
        points: [
          { date: "2026-10-15", closeCents: 5736 },
          { date: "2026-10-16", closeCents: 5968 },
          { date: "2026-10-19", closeCents: 5800 },
        ],
      });
    });

    it("histórico: fonte fora serve a cópia guardada; sem cópia, 503", async () => {
      // O dado novo expirou; a cópia de segurança continua lá.
      await clearMarketCache("guara:market:history:PETR4:3mo");
      fake.setDown(true);
      try {
        const stale = await get("/assets/PETR4/history?range=3mo").expect(200);
        expect((stale.body as { points: unknown[] }).points).toHaveLength(3);

        const failed = await get("/assets/ITUB4/history?range=3mo").expect(503);
        expect(failed.body).toEqual({
          error: {
            code: "UPSTREAM_UNAVAILABLE",
            message: "Não conseguimos buscar esses dados agora. Tente de novo em alguns minutos.",
            details: null,
          },
        });
      } finally {
        fake.setDown(false);
      }
    });

    it("página do ativo no free: recursos pagos null e dataPlanLimits", async () => {
      const response = await get("/assets/PETR4").expect(200);
      const body = response.body as {
        asset: { symbol: string };
        quote: { priceCents: number };
        performance: { period: string }[];
        dividends: unknown;
        fundamentals: unknown;
        corporateEvents: unknown;
        dataPlanLimits: string[];
      };
      expect(body.asset.symbol).toBe("PETR4");
      expect(body.quote.priceCents).toBe(5800);
      expect(body.performance.map((item) => item.period)).toEqual(["1mo", "3mo", "6mo", "1y"]);
      expect(body.dividends).toBeNull();
      expect(body.fundamentals).toBeNull();
      expect(body.corporateEvents).toBeNull();
      expect(body.dataPlanLimits).toEqual(["dividends", "fundamentals", "long_history"]);
      expect(fake.callsTo("/v2/stocks/dividends")).toHaveLength(0);
    });

    it("ativo fora do catálogo é 404; ticker inválido é 422", async () => {
      const missing = await get("/assets/NOPE3").expect(404);
      expect((missing.body as { error: { message: string } }).error.message).toBe(
        "Não encontramos esse ativo.",
      );
      await get("/assets/PETR4%3BDROP").expect(422);
    });
  });

  describe("HTTP (plano startup)", () => {
    let paid: INestApplication<App>;
    let paidToken: string;
    const original = process.env.BRAPI_PLAN;

    beforeAll(async () => {
      process.env.BRAPI_PLAN = "startup";
      let paidAuth: TestAuth;
      ({ app: paid, auth: paidAuth } = await createTestApp([[HTTP_FETCH, fake.fetchFn]]));
      paidToken = await paidAuth.sign({ sub: await users.create() });
    });

    afterAll(async () => {
      if (original === undefined) delete process.env.BRAPI_PLAN;
      else process.env.BRAPI_PLAN = original;
      await paid.close();
    });

    it("página do ativo traz balanço, proventos dos últimos 12 meses e eventos", async () => {
      const response = await request(paid.getHttpServer())
        .get("/v1/market/assets/PETR4")
        .set("Authorization", `Bearer ${paidToken}`)
        .expect(200);
      const body = response.body as {
        fundamentals: unknown;
        dividends: {
          last12Months: { label: string }[];
          totalPerShare: string;
          dividendYieldPct: string;
        };
        corporateEvents: { label: string }[];
        dataPlanLimits: string[];
      };
      expect(body.fundamentals).toEqual({
        endDate: "2025-12-31",
        totalAssetsCents: 122338900000000,
        totalLiabilitiesCents: 80580200000000,
        equityCents: 41758700000000,
        cashCents: 3560800000000,
      });
      // JCP e dividendo com data com em 21/08/2026; o de abril de 2025 fica fora.
      expect(body.dividends.last12Months.map((item) => item.label)).toEqual(["JCP", "DIVIDENDO"]);
      expect(body.dividends.totalPerShare).toBe("0.67407131");
      // 0,67407131 / 58,00 = 1,16%.
      expect(body.dividends.dividendYieldPct).toBe("1.16");
      expect(body.corporateEvents.map((item) => item.label)).toEqual([
        "DESDOBRAMENTO",
        "GRUPAMENTO",
      ]);
      expect(body.dataPlanLimits).toEqual([]);
    });
  });
});
