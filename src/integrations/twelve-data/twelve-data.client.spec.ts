import { AppConfig, type Env } from "@/config";
import { fixture, jsonResponse } from "../../../test/fixtures";
import type { FetchFn } from "../http";
import { HttpTwelveDataClient, toUsMicCode } from "./twelve-data.client";

type Route = (url: URL) => Response | undefined;

function setup(routes: Route[], apiKey: string | null = "td-key") {
  const calls: Array<{ url: URL; headers: Record<string, string> }> = [];
  const fetchFn: FetchFn = (input, init) => {
    const url = new URL(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    for (const route of routes) {
      const response = route(url);
      if (response) return Promise.resolve(response);
    }
    return Promise.resolve(jsonResponse(fixture("twelve-data/error-404-symbol.json"), 404));
  };
  const env = {
    TWELVE_DATA_BASE_URL: "https://td.test/",
    TWELVE_DATA_API_KEY: apiKey ?? undefined,
  } as unknown as Env;
  return { client: new HttpTwelveDataClient(new AppConfig(env), fetchFn), calls };
}

const on =
  (path: string, body: unknown, status = 200, match: (url: URL) => boolean = () => true): Route =>
  (url) =>
    url.pathname === path && match(url) ? jsonResponse(body, status) : undefined;

describe("HttpTwelveDataClient", () => {
  describe("getQuote", () => {
    it("lê a cotação como texto decimal e manda a chave só no header", async () => {
      const { client, calls } = setup([on("/quote", fixture("twelve-data/quote-aapl.json"))]);
      const quote = await client.getQuote("AAPL", "XNAS");

      expect(quote).toEqual({
        symbol: "AAPL",
        micCode: "XNAS",
        name: "Apple Inc.",
        currency: "USD",
        price: "350.79",
        previousClose: "342.37",
        changePercent: "2.46",
        asOf: new Date(1794241020 * 1000),
        isMarketOpen: true,
      });
      const { url, headers } = calls[0]!;
      expect(headers.Authorization).toBe("apikey td-key");
      expect(url.searchParams.has("apikey")).toBe(false);
      expect(url.toString()).not.toContain("td-key");
      // Nasdaq vai pelo nome da bolsa: a Twelve Data responde pelo segmento (XNGS).
      expect(url.searchParams.get("exchange")).toBe("NASDAQ");
      expect(url.searchParams.get("symbol")).toBe("AAPL");
    });

    it("outras bolsas vão pelo MIC", async () => {
      const { client, calls } = setup([on("/quote", fixture("twelve-data/quote-spy.json"))]);
      const quote = await client.getQuote("SPY", "ARCX");
      expect(quote?.price).toBe("715.33");
      expect(calls[0]!.url.searchParams.get("mic_code")).toBe("ARCX");
    });

    it("campos null continuam null (nada inventado)", async () => {
      const { client } = setup([on("/quote", fixture("twelve-data/quote-nulls.json"))]);
      expect(await client.getQuote("AAPL", "XNAS")).toEqual({
        symbol: "AAPL",
        micCode: "XNAS",
        name: null,
        currency: "USD",
        price: null,
        previousClose: null,
        changePercent: null,
        asOf: null,
        isMarketOpen: null,
      });
    });

    it("preço que não é número positivo vira null", async () => {
      const body = { ...fixture<object>("twelve-data/quote-aapl.json"), close: "abc" };
      const { client } = setup([on("/quote", body)]);
      expect((await client.getQuote("AAPL", "XNAS"))?.price).toBeNull();
    });

    it("símbolo inválido devolve null (HTTP 404 ou erro no corpo com HTTP 200)", async () => {
      const notFound = fixture("twelve-data/error-404-symbol.json");
      expect(await setup([on("/quote", notFound, 404)]).client.getQuote("ZZZQ", "XNAS")).toBeNull();
      expect(await setup([on("/quote", notFound, 200)]).client.getQuote("ZZZQ", "XNAS")).toBeNull();
    });

    it("429 sobe como rate_limited, mesmo com HTTP 200", async () => {
      const limit = fixture("twelve-data/error-429.json");
      for (const status of [429, 200]) {
        await expect(
          setup([on("/quote", limit, status)]).client.getQuote("AAPL", "XNAS"),
        ).rejects.toMatchObject({ service: "twelve-data", kind: "rate_limited", status: 429 });
      }
    });

    it("5xx sobe como unavailable", async () => {
      await expect(
        setup([on("/quote", { status: "error", code: 500 }, 500)]).client.getQuote("AAPL", "XNAS"),
      ).rejects.toMatchObject({ kind: "unavailable" });
    });

    it("sem chave não faz chamada", async () => {
      const { client, calls } = setup([], null);
      expect(client.configured).toBe(false);
      await expect(client.getQuote("AAPL", "XNAS")).rejects.toMatchObject({ kind: "auth" });
      expect(calls).toHaveLength(0);
    });
  });

  describe("searchSymbol", () => {
    it("só ações e ETFs com o ticker exato nas bolsas dos EUA", async () => {
      const { client } = setup([
        on(
          "/symbol_search",
          fixture("twelve-data/symbol-search-aapl.json"),
          200,
          (url) => url.searchParams.get("symbol") === "AAPL",
        ),
        on("/symbol_search", fixture("twelve-data/symbol-search-spy.json")),
      ]);
      expect(await client.searchSymbol("aapl")).toEqual([
        {
          symbol: "AAPL",
          name: "Apple Inc.",
          exchange: "NASDAQ",
          micCode: "XNAS",
          instrumentType: "stock",
          currency: "USD",
        },
      ]);
      expect(await client.searchSymbol("SPY")).toEqual([
        {
          symbol: "SPY",
          name: "State Street SPDR S&P 500 ETF Trust",
          exchange: "NYSE",
          micCode: "ARCX",
          instrumentType: "etf",
          currency: "USD",
        },
      ]);
    });
  });
});

describe("toUsMicCode", () => {
  it("junta os segmentos da Nasdaq em XNAS e recusa bolsas fora dos EUA", () => {
    expect(toUsMicCode("XNGS")).toBe("XNAS");
    expect(toUsMicCode("xnms")).toBe("XNAS");
    expect(toUsMicCode("ARCX")).toBe("ARCX");
    expect(toUsMicCode("XNYS")).toBe("XNYS");
    expect(toUsMicCode("IEXG")).toBeNull();
    expect(toUsMicCode("XBUE")).toBeNull();
    expect(toUsMicCode(null)).toBeNull();
  });
});
