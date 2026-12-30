import { AppConfig, type Env } from "@/config";
import { fixture, jsonResponse } from "../../../test/fixtures";
import { type FetchFn, UpstreamError } from "../http";
import { HttpBrapiClient } from "./brapi.client";
import type { BrapiPlan } from "./brapi.types";

type Route = (url: URL) => Response | undefined;

function setup(plan: BrapiPlan, routes: Route[], token: string | null = "tok") {
  const calls: Array<{ url: URL; headers: Record<string, string> }> = [];
  const fetchFn: FetchFn = (input, init) => {
    const url = new URL(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    for (const route of routes) {
      const response = route(url);
      if (response) return Promise.resolve(response);
    }
    return Promise.resolve(jsonResponse({ error: true }, 404));
  };
  const env = {
    BRAPI_PLAN: plan,
    BRAPI_BASE_URL: "https://brapi.test/api/",
    BRAPI_TOKEN: token ?? undefined,
  } as unknown as Env;
  return { client: new HttpBrapiClient(new AppConfig(env), fetchFn), calls };
}

const on =
  (path: string, body: unknown, status = 200, match: (url: URL) => boolean = () => true): Route =>
  (url) =>
    url.pathname === `/api${path}` && match(url) ? jsonResponse(body, status) : undefined;

describe("HttpBrapiClient", () => {
  describe("getQuotes", () => {
    it("converte reais em centavos e manda o token no header", async () => {
      const { client, calls } = setup("free", [
        on("/v2/stocks/quote", fixture("brapi/quote-petr4.json")),
      ]);
      const [quote] = await client.getQuotes(["PETR4"]);

      expect(quote).toEqual({
        requestedSymbol: "PETR4",
        symbol: "PETR4",
        name: "Petroleo Brasileiro SA Pfd",
        currency: "BRL",
        priceCents: 5800,
        previousCloseCents: 5968,
        dayHighCents: 5930,
        dayLowCents: 5795,
        week52HighCents: 5968,
        week52LowCents: 2947,
        changePercent: "-2.82",
        quotedAt: new Date("2026-10-20T12:38:30.000Z"),
      });
      expect(calls[0]!.url.searchParams.get("symbols")).toBe("PETR4");
      expect(calls[0]!.headers.Authorization).toBe("Bearer tok");
    });

    it("preço abaixo de meio centavo fica sem cotação, não valendo zero", async () => {
      const { client } = setup("startup", [
        on("/v2/crypto", { coins: [{ coin: "SHIB", regularMarketPrice: 0.00004 }] }),
      ]);
      const [quote] = await client.getCryptoQuotes(["SHIB"]);
      expect(quote).toMatchObject({ symbol: "SHIB", priceCents: null });
    });

    it("criptomoeda que a fonte não conhece vira lista vazia, como nas ações", async () => {
      const { client } = setup("startup", []);
      await expect(client.getCryptoQuotes(["XYZ"])).resolves.toEqual([]);
    });

    it("sem token não manda Authorization", async () => {
      const { client, calls } = setup(
        "free",
        [on("/v2/stocks/quote", fixture("brapi/quote-petr4.json"))],
        null,
      );
      await client.getQuotes(["PETR4"]);
      expect(calls[0]!.headers.Authorization).toBeUndefined();
    });

    it("no plano free pede um ticker por vez; no startup, em lote", async () => {
      const both = fixture<{ results: unknown[] }>("brapi/quote-vale3-itub4.json");
      const single = (symbol: string) => ({
        results: both.results.filter((item) => (item as { symbol: string }).symbol === symbol),
      });
      const routes: Route[] = [
        on(
          "/v2/stocks/quote",
          single("VALE3"),
          200,
          (url) => url.searchParams.get("symbols") === "VALE3",
        ),
        on(
          "/v2/stocks/quote",
          single("ITUB4"),
          200,
          (url) => url.searchParams.get("symbols") === "ITUB4",
        ),
        on("/v2/stocks/quote", both),
      ];

      const free = setup("free", routes);
      const freeQuotes = await free.client.getQuotes(["VALE3", "ITUB4", "VALE3"]);
      expect(free.calls.map((call) => call.url.searchParams.get("symbols"))).toEqual([
        "VALE3",
        "ITUB4",
      ]);
      expect(freeQuotes.map((quote) => quote.symbol)).toEqual(["VALE3", "ITUB4"]);
      // 36.6763849 reais: arredonda para o centavo.
      expect(freeQuotes[1]!.week52LowCents).toBe(3668);

      const startup = setup("startup", routes);
      await startup.client.getQuotes(["VALE3", "ITUB4"]);
      expect(startup.calls.map((call) => call.url.searchParams.get("symbols"))).toEqual([
        "VALE3,ITUB4",
      ]);
    });

    it("404 (nenhum ticker encontrado) vira lista vazia", async () => {
      const { client } = setup("free", []);
      await expect(client.getQuotes(["XXXX3"])).resolves.toEqual([]);
    });

    it("403 do plano vira UpstreamError kind=plan", async () => {
      const { client } = setup("free", [on("/v2/stocks/quote", { error: true }, 403)]);
      await expect(client.getQuotes(["^BVSP"])).rejects.toMatchObject({
        name: "UpstreamError",
        kind: "plan",
        status: 403,
      });
    });

    it("falha de rede vira kind=unavailable", async () => {
      const env = {
        BRAPI_PLAN: "free",
        BRAPI_BASE_URL: "https://brapi.test/api",
      } as unknown as Env;
      const client = new HttpBrapiClient(new AppConfig(env), () =>
        Promise.reject(new TypeError("fetch failed")),
      );
      const error = await client.getQuotes(["PETR4"]).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(UpstreamError);
      expect(error).toMatchObject({ kind: "unavailable", status: null });
    });
  });

  it("getHistory devolve dias de SP em ordem cronológica", async () => {
    const { client, calls } = setup("free", [
      on("/v2/stocks/historical", fixture("brapi/historical-petr4.json")),
    ]);
    const points = await client.getHistory("PETR4", "3mo");

    expect(points).toEqual([
      { date: "2026-10-15", closeCents: 5736, adjustedClose: "57.36" },
      { date: "2026-10-16", closeCents: 5968, adjustedClose: "59.68" },
      // Amostra das 9h38 de terça (antes do pregão): o último candle é o de segunda.
      { date: "2026-10-19", closeCents: 5800, adjustedClose: "58" },
    ]);
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual({
      symbols: "PETR4",
      range: "3mo",
      interval: "1d",
    });
  });

  describe("listCatalog", () => {
    const pages: Route[] = [
      on(
        "/v2/tickers",
        fixture("brapi/tickers-page-1.json"),
        200,
        (url) => url.searchParams.get("page") === "1",
      ),
      on(
        "/v2/tickers",
        fixture("brapi/tickers-page-2.json"),
        200,
        (url) => url.searchParams.get("page") === "2",
      ),
      on("/v2/crypto/available", fixture("brapi/crypto-available.json")),
    ];

    it("percorre as páginas e classifica os ativos", async () => {
      const { client, calls } = setup("free", pages);
      const catalog = await client.listCatalog();

      expect(catalog.map((entry) => [entry.symbol, entry.assetType, entry.isActive])).toEqual([
        ["ITUB4", "stock", true],
        ["KNRI11", "fii", true],
        ["^BVSP", "index", true],
        ["BOVA11", "etf", true],
        ["TAEE11", "unit", false],
      ]);
      expect(catalog.find((entry) => entry.symbol === "KNRI11")).toMatchObject({
        longName: null,
        sector: "Miscellaneous",
      });
      expect(calls[0]!.url.searchParams.get("limit")).toBe("2000");
      // free não tem cripto: nem chama a lista.
      expect(calls.some((call) => call.url.pathname.includes("crypto"))).toBe(false);
    });

    it("para se a fonte nunca disser que acabou", async () => {
      const endless = on("/v2/tickers", { results: [], pagination: { hasNextPage: true } });
      const { client, calls } = setup("free", [endless]);
      await expect(client.listCatalog()).rejects.toMatchObject({ kind: "unavailable" });
      expect(calls).toHaveLength(100);
    });

    it("nos planos pagos inclui as criptomoedas", async () => {
      const { client } = setup("startup", pages);
      const catalog = await client.listCatalog();
      expect(
        catalog.filter((entry) => entry.assetType === "crypto").map((entry) => entry.symbol),
      ).toEqual(["BTC", "ETH", "SOL"]);
    });
  });

  describe("recursos pagos", () => {
    it("no free, proventos, balanço e cripto falham com kind=plan sem chamar a Brapi", async () => {
      const { client, calls } = setup("free", []);
      await expect(client.getDividends("PETR4")).rejects.toMatchObject({ kind: "plan" });
      await expect(client.getLatestBalanceSheet("PETR4")).rejects.toMatchObject({ kind: "plan" });
      await expect(client.getCryptoHistory("BTC", "1mo")).rejects.toMatchObject({ kind: "plan" });
      await expect(client.getCryptoQuotes(["BTC"])).resolves.toEqual([]);
      expect(calls).toHaveLength(0);
    });

    it("getDividends separa proventos em dinheiro e eventos societários", async () => {
      const { client } = setup("startup", [
        on("/v2/stocks/dividends", fixture("brapi/dividends-petr4.json")),
      ]);
      const dividends = await client.getDividends("PETR4");

      expect(dividends.cash[0]).toEqual({
        label: "JCP",
        ratePerShare: "0.20250435",
        lastDatePrior: "2026-08-21",
        exDate: "2026-08-24",
        paymentDate: "2026-12-21",
        relatedTo: null,
      });
      expect(dividends.cash).toHaveLength(3);
      expect(dividends.events[0]).toEqual({
        label: "DESDOBRAMENTO",
        factor: "2",
        description: "2 para 1",
        lastDatePrior: "2008-04-25",
        exDate: null,
      });
    });

    it("getDividends de quem não é ação (400) volta vazio", async () => {
      const { client } = setup("startup", [on("/v2/stocks/dividends", { error: true }, 400)]);
      await expect(client.getDividends("KNRI11")).resolves.toEqual({ cash: [], events: [] });
    });

    it("getLatestBalanceSheet pega o período mais recente", async () => {
      const { client, calls } = setup("pro", [
        on("/v2/stocks/balance-sheet", fixture("brapi/balance-sheet-petr4.json")),
      ]);
      await expect(client.getLatestBalanceSheet("PETR4")).resolves.toEqual({
        endDate: "2025-12-31",
        totalAssetsCents: 122338900000000,
        totalLiabilitiesCents: 80580200000000,
        equityCents: 41758700000000,
        cashCents: 3560800000000,
      });
      expect(calls[0]!.url.searchParams.get("period")).toBe("annual");
    });

    it("cotação e histórico de cripto em BRL", async () => {
      const { client, calls } = setup("startup", [
        on("/v2/crypto", fixture("brapi/crypto-btc.json")),
      ]);
      const [quote] = await client.getCryptoQuotes(["BTC"]);
      expect(quote).toMatchObject({
        symbol: "BTC",
        name: "Bitcoin",
        priceCents: 61234567,
        changePercent: "-0.51",
      });
      expect(calls[0]!.url.searchParams.get("currency")).toBe("BRL");

      const history = await client.getCryptoHistory("BTC", "1mo");
      expect(history.map((point) => point.date)).toEqual(["2026-10-18", "2026-10-19"]);
    });
  });

  describe("câmbio", () => {
    it("no free falha com kind=plan sem chamar a Brapi", async () => {
      const { client, calls } = setup("free", []);
      await expect(client.getCurrencyQuotes(["USD-BRL"])).rejects.toMatchObject({ kind: "plan" });
      await expect(
        client.getCurrencyHistory("USD-BRL", "2026-11-01", "2026-11-06"),
      ).rejects.toMatchObject({ kind: "plan" });
      expect(calls).toHaveLength(0);
    });

    it("cotação do momento: preço de compra como texto decimal", async () => {
      const { client, calls } = setup("startup", [
        on("/v2/currency", fixture("brapi/currency-usd-brl.json")),
      ]);
      await expect(client.getCurrencyQuotes(["USD-BRL"])).resolves.toEqual([
        { pair: "USD-BRL", bid: "5.387", quotedAt: new Date(1794241020 * 1000) },
      ]);
      expect(calls[0]!.url.searchParams.get("currency")).toBe("USD-BRL");
    });

    it("cotação sem preço válido fica de fora", async () => {
      const body = { currency: [{ fromCurrency: "USD", toCurrency: "BRL", bidPrice: "0" }] };
      const { client } = setup("startup", [on("/v2/currency", body)]);
      await expect(client.getCurrencyQuotes(["USD-BRL"])).resolves.toEqual([]);
    });

    it("histórico: fechamento PTAX por dia útil, dentro do intervalo pedido", async () => {
      const { client, calls } = setup("startup", [
        on("/v2/currency/historical", fixture("brapi/currency-historical-usd-brl.json")),
      ]);
      const points = await client.getCurrencyHistory("USD-BRL", "2026-10-29", "2026-11-05");
      expect(points).toEqual([
        { date: "2026-10-29", value: "5.3684" },
        { date: "2026-10-30", value: "5.3912" },
        { date: "2026-11-03", value: "5.4105" },
        { date: "2026-11-04", value: "5.3998" },
        { date: "2026-11-05", value: "5.3807" },
      ]);
      const query = calls[0]!.url.searchParams;
      expect(query.get("currency")).toBe("USD-BRL");
      expect(query.get("startDate")).toBe("2026-10-29");
      expect(query.get("endDate")).toBe("2026-11-05");
    });
  });
});
