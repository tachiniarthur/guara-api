import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types";
import { HTTP_FETCH } from "@/integrations";
import {
  CreditBudgetService,
  ForeignListingsRegistry,
  RefreshForeignQuotesJob,
} from "@/modules/market/prices";
import { WorkerModule } from "@/worker.module";
import { fixtureFetch } from "./utils/fixture-fetch";
import { clearMarketCache } from "./utils/market";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

/**
 * Cotação de ativos dos EUA (Twelve Data falsa) com câmbio da Brapi (plano Startup falso), a
 * trava de licença `dev` e o orçamento de créditos no banco de verdade. A API só lê o cache e
 * pede ao worker (fila `market`) o que faltar: o teste sobe os dois.
 */
describe("cotações dos EUA (e2e)", () => {
  const users = createUserFactory();
  const fake = fixtureFetch();
  const env = { ...process.env };
  let app: INestApplication<App>;
  let worker: INestApplicationContext;
  let auth: TestAuth;
  let allowed: string;
  let other: string;

  const clean = async () => {
    await users.sql`delete from public.asset_price_cache where symbol in ('AAPL', 'SPY', 'ZZZQ')`;
    await users.sql`delete from public.fx_rates where pair = 'USD-BRL'`;
    await users.sql`delete from public.provider_credit_usage where provider = 'twelve_data'`;
    await users.sql`delete from public.foreign_assets where symbol in ('AAPL', 'SPY')`;
    await clearMarketCache();
  };

  beforeAll(async () => {
    await clean();
    allowed = await users.create();
    other = await users.create();
    Object.assign(process.env, {
      TWELVE_DATA_API_KEY: "e2e-key",
      TWELVE_DATA_LICENSE: "dev",
      TWELVE_DATA_ALLOWED_USER_IDS: allowed,
      BRAPI_PLAN: "startup",
      // Folga no minuto: o teste faz várias buscas seguidas (80% de 20 = 16 por minuto).
      TWELVE_DATA_CREDITS_PER_MINUTE: "20",
    });
    const workerRef = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(HTTP_FETCH)
      .useValue(fake.fetchFn)
      .compile();
    worker = await workerRef.createNestApplication({ logger: ["error"] }).init();
    ({ app, auth } = await createTestApp([[HTTP_FETCH, fake.fetchFn]]));
  });

  afterAll(async () => {
    process.env = env;
    await app?.close();
    await worker?.close();
    await clean();
    await users.cleanup();
  });

  const quote = async (userId: string, path: string) =>
    request(app.getHttpServer())
      .get(`/v1/market/assets/${path}`)
      .set("Authorization", `Bearer ${await auth.sign({ sub: userId })}`);
  const post = async (userId: string, path: string, body: object) =>
    request(app.getHttpServer())
      .post(`/v1/investments/${path}`)
      .set("Authorization", `Bearer ${await auth.sign({ sub: userId })}`)
      .send(body);

  it("AAPL (XNAS) e SPY (ARCX): preço em US$, valor em reais, câmbio e asOf", async () => {
    const aapl = await quote(allowed, "AAPL/quote?mic=XNAS");
    expect(aapl.status).toBe(200);
    expect(aapl.body).toEqual({
      symbol: "AAPL",
      micCode: "XNAS",
      currency: "USD",
      price: "350.79",
      previousClose: "342.37",
      changePercent: "2.46",
      // 350,79 × 5,387 = 1.889,70573
      priceBrlCents: 188971,
      fx: { pair: "USD-BRL", rate: "5.387", date: "2026-11-09", kind: "spot" },
      asOf: new Date(1794241020 * 1000).toISOString(),
      fetchedAt: expect.any(String) as string,
      source: "twelve_data",
      delayed: false,
    });

    const spy = await quote(allowed, "spy/quote?mic=arcx");
    expect(spy.status).toBe(200);
    expect(spy.body).toMatchObject({
      symbol: "SPY",
      micCode: "ARCX",
      currency: "USD",
      price: "715.33",
      // 715,33 × 5,387 = 3.853,48271
      priceBrlCents: 385348,
      source: "twelve_data",
    });
    expect(spy.body.asOf).not.toBeNull();

    // Chave só no header, nunca na URL.
    const sent = fake.requestsTo("api.twelvedata.com");
    expect(sent.length).toBeGreaterThan(0);
    for (const call of sent) {
      expect(call.headers.Authorization).toBe("apikey e2e-key");
      expect(call.url.toString()).not.toContain("e2e-key");
    }
  });

  it("guarda o preço e o câmbio no banco e não busca de novo enquanto valem", async () => {
    const before = fake.requestsTo("api.twelvedata.com").length;
    await quote(allowed, "AAPL/quote?mic=XNAS");
    expect(fake.requestsTo("api.twelvedata.com")).toHaveLength(before);

    const [cached] = await users.sql<{ price: string; currency: string; source: string }[]>`
      select price::text, currency, source from public.asset_price_cache
      where symbol = 'AAPL' and mic_code = 'XNAS'
    `;
    expect(cached).toEqual({ price: "350.7900000000", currency: "USD", source: "twelve_data" });
    const [fx] = await users.sql<{ rate: string; kind: string }[]>`
      select rate::text, kind from public.fx_rates where pair = 'USD-BRL'
    `;
    expect(fx).toEqual({ rate: "5.38700000", kind: "spot" });
  });

  it("usuário fora da allowlist (licença dev) recebe null, sem gastar crédito", async () => {
    const before = fake.requestsTo("api.twelvedata.com").length;
    const response = await quote(other, "SPY/quote?mic=ARCX");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      symbol: "SPY",
      micCode: "ARCX",
      price: null,
      priceBrlCents: null,
      asOf: null,
      source: null,
    });
    expect(fake.requestsTo("api.twelvedata.com")).toHaveLength(before);
  });

  it("símbolo desconhecido e bolsa fora dos EUA: null, nunca 404", async () => {
    const unknown = await quote(allowed, "ZZZQ/quote?mic=XNAS");
    expect(unknown.status).toBe(200);
    expect(unknown.body).toMatchObject({ price: null, priceBrlCents: null });

    const europe = await quote(allowed, "VUAA/quote?mic=XLON");
    expect(europe.status).toBe(200);
    expect(europe.body).toMatchObject({ micCode: "XLON", price: null });
  });

  it("MIC inválido: 422", async () => {
    const response = await quote(allowed, "AAPL/quote?mic=NASDAQ");
    expect(response.status).toBe(422);
  });

  it("orçamento de créditos: a reserva no banco para no teto (80% de 20 por minuto)", async () => {
    const budget = worker.get(CreditBudgetService);
    const minute = new Date("2030-01-02T10:00:00Z");
    const results: boolean[] = [];
    // Em paralelo, como API e worker ao mesmo tempo: o teto vale mesmo assim.
    results.push(
      ...(await Promise.all(
        Array.from({ length: 25 }, () => budget.reserve("twelve_data", 1, minute)),
      )),
    );
    expect(results.filter(Boolean)).toHaveLength(16);
    const [row] = await users.sql<{ credits: number }[]>`
      select credits from public.provider_credit_usage
      where provider = 'twelve_data' and period = 'minute' and period_start = ${minute}
    `;
    expect(row?.credits).toBe(16);
  });

  describe("posição dos EUA", () => {
    let positionId: string;
    const aapl = {
      instrumentType: "stock",
      symbol: "AAPL",
      micCode: "XNAS",
      quantity: "2",
      originalAveragePrice: "300",
      purchasedOn: "2026-11-04",
    };

    it("cadastra com o preço médio em US$ convertido pelo PTAX do dia da compra", async () => {
      const response = await post(allowed, "positions", aapl);
      expect(response.status).toBe(201);
      positionId = (response.body as { id: string }).id;
      expect(response.body).toMatchObject({
        name: "Apple Inc.",
        symbol: "AAPL",
        micCode: "XNAS",
        currency: "USD",
        country: "US",
        quantity: "2",
        originalAveragePrice: "300",
        // 300 × 5,3998 (PTAX de 04/11) = 1.619,94
        averagePriceCents: 161994,
        costCents: 323988,
        // Cotação em reais: 350,79 × 5,387 = 1.889,71
        priceCents: 188971,
        valueCents: 377942,
        valuationSource: "quote",
        originalPrice: "350.79",
        originalValue: "701.58",
        fx: { pair: "USD-BRL", rate: "5.387", date: "2026-11-09", kind: "spot" },
      });
      const [stored] = await users.sql<{ purchased_on: string; original_average_price: string }[]>`
        select purchased_on::text, original_average_price::text from public.investment_positions
        where id = ${positionId}
      `;
      expect(stored).toEqual({
        purchased_on: "2026-11-04",
        original_average_price: "300.0000000000",
      });
    });

    it("entra no patrimônio em reais", async () => {
      const response = await request(app.getHttpServer())
        .get("/v1/investments/summary")
        .set("Authorization", `Bearer ${await auth.sign({ sub: allowed })}`);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ investedCents: 377942, costCents: 323988 });
    });

    it("aporte em US$: converte pelo PTAX do dia e recalcula os dois preços médios", async () => {
      const response = await post(allowed, `positions/${positionId}/movements`, {
        kind: "contribution",
        originalAmount: "340",
        quantity: "1",
        occurredOn: "2026-11-05",
      });
      expect(response.status).toBe(201);
      // 340 × 5,3807 = 1.829,438 → R$ 1.829,44
      expect(response.body).toMatchObject({
        movement: { amountCents: 182944, quantity: "1" },
        position: {
          quantity: "3",
          // (2 × 1.619,94 + 1.829,44) / 3 = 1.689,773…
          averagePriceCents: 168977,
          // (2 × 300 + 340) / 3
          originalAveragePrice: "313.3333333333",
        },
      });
    });

    it("aporte em reais numa posição dos EUA: 422", async () => {
      const response = await post(allowed, `positions/${positionId}/movements`, {
        kind: "contribution",
        amountCents: 100000,
        quantity: "1",
        occurredOn: "2026-11-05",
      });
      expect(response.status).toBe(422);
    });

    it("correção: preço médio em US$, com o em reais pelo mesmo câmbio; em reais, 422", async () => {
      const patch = async (body: object) =>
        request(app.getHttpServer())
          .patch(`/v1/investments/positions/${positionId}`)
          .set("Authorization", `Bearer ${await auth.sign({ sub: allowed })}`)
          .send(body);
      expect((await patch({ averagePriceCents: 100 })).status).toBe(422);
      const response = await patch({ originalAveragePrice: "626.6666666666" });
      expect(response.status).toBe(200);
      // O dobro em US$ é o dobro em reais (2 × 1.689,77).
      expect(response.body).toMatchObject({
        originalAveragePrice: "626.6666666666",
        averagePriceCents: 337954,
      });
    });

    it("sem o dia da compra, com preço em reais ou ticker desconhecido: 422", async () => {
      const { purchasedOn: _p, ...noDate } = aapl;
      expect((await post(allowed, "positions", noDate)).status).toBe(422);
      expect((await post(allowed, "positions", { ...aapl, averagePriceCents: 100 })).status).toBe(
        422,
      );
      expect((await post(allowed, "positions", { ...aapl, symbol: "ZZZQ" })).status).toBe(422);
      expect(
        (await post(allowed, "positions", { ...aapl, symbol: "SPY", micCode: "ARCX" })).body,
      ).toMatchObject({ error: { code: "VALIDATION_ERROR", message: "SPY é ETF na bolsa." } });
    });

    it("worker: atualiza só os pares das posições dos usuários liberados", async () => {
      await users.sql`delete from public.asset_price_cache where symbol = 'AAPL'`;
      const result = await worker.get(RefreshForeignQuotesJob).run();
      expect(result.held).toBe(1);
      expect(result.fetched).toBe(1);
      const [row] = await users.sql<{ price: string }[]>`
        select price::text from public.asset_price_cache where symbol = 'AAPL' and mic_code = 'XNAS'
      `;
      expect(row?.price).toBe("350.7900000000");
      // Logo em seguida, o preço ainda vale: não gasta crédito.
      await expect(worker.get(RefreshForeignQuotesJob).run()).resolves.toMatchObject({
        due: 0,
        fetched: 0,
      });
    });

    it("usuário fora da allowlist (licença dev) não cadastra ativo dos EUA", async () => {
      const response = await post(other, "positions", aapl);
      expect(response.status).toBe(422);
      expect(JSON.stringify(response.body)).toContain("não estão liberados");
    });
  });

  describe("alertas de preço dos EUA", () => {
    const api = async (userId: string, method: "get" | "post", path: string, body?: object) => {
      const req = request(app.getHttpServer())
        [method](`/v1/${path}`)
        .set("Authorization", `Bearer ${await auth.sign({ sub: userId })}`);
      return body ? req.send(body) : req;
    };
    let alertId: string;

    it("cria com alvo em dólar e mostra o preço atual em US$", async () => {
      const response = await api(allowed, "post", "price-alerts", {
        symbol: "SPY",
        micCode: "ARCX",
        direction: "buy",
        targetPriceCents: 70000,
      });
      expect(response.status).toBe(201);
      alertId = (response.body as { id: string }).id;
      expect(response.body).toMatchObject({
        symbol: "SPY",
        micCode: "ARCX",
        currency: "USD",
        assetName: "State Street SPDR S&P 500 ETF Trust",
        targetPriceCents: 70000,
        currentPriceCents: 71533,
        distanceCents: -1533,
        status: "active",
      });
    });

    it("alvo já atingido: 422 com o preço em US$", async () => {
      const response = await api(allowed, "post", "price-alerts", {
        symbol: "SPY",
        micCode: "ARCX",
        direction: "sell",
        targetPriceCents: 70000,
      });
      expect(response.status).toBe(422);
      expect(JSON.stringify(response.body)).toContain("US$ 715,33");
    });

    it("fora da allowlist: 422", async () => {
      const response = await api(other, "post", "price-alerts", {
        symbol: "SPY",
        micCode: "ARCX",
        direction: "buy",
        targetPriceCents: 70000,
      });
      expect(response.status).toBe(422);
    });

    it("o worker acompanha o par do alerta e dispara com o preço novo, avisando em US$", async () => {
      // A fonte do alerta entra no job das cotações dos EUA (SPY não está em nenhuma posição).
      const listings = await worker.get(ForeignListingsRegistry).collect();
      expect(listings).toContainEqual({ symbol: "SPY", micCode: "ARCX" });

      // Cotação nova abaixo do alvo, como se o job tivesse acabado de buscar.
      await worker.get(ForeignListingsRegistry).notify(
        new Map([
          [
            "SPY@ARCX",
            {
              symbol: "SPY",
              micCode: "ARCX",
              price: "699.5",
              previousClose: null,
              changePercent: null,
              currency: "USD",
              asOf: new Date(),
              fetchedAt: new Date(),
              source: "twelve_data" as const,
              delayed: false,
            },
          ],
        ]),
      );
      const fired = await api(allowed, "get", `price-alerts/${alertId}`);
      expect(fired.body).toMatchObject({ status: "triggered", triggeredPriceCents: 69950 });
      const inbox = await api(allowed, "get", "notifications");
      expect(inbox.body.data).toContainEqual(
        expect.objectContaining({
          type: "price_alert_triggered",
          body: "SPY está cotado a US$ 699,50. Seu alerta de compra era em US$ 700,00.",
          data: expect.objectContaining({ currency: "USD", micCode: "ARCX", priceCents: 69950 }),
        }),
      );
    });
  });
});
