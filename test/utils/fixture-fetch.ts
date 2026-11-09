import type { FetchFn } from "@/integrations";
import { fixture, jsonResponse } from "../fixtures";

/** Token que o Expo falso responde como `DeviceNotRegistered` no envio. */
export const UNREGISTERED_TOKEN = "ExponentPushToken[e2e-unregistered]";

export interface RecordedRequest {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** Séries de macroeconomia da Brapi com fixture (`symbols` → arquivo). */
const MACRO_FIXTURES: Record<string, string> = {
  cdi: "brapi/macro-cdi.json",
  selic: "brapi/macro-selic.json",
  ipca12m: "brapi/macro-ipca12m.json",
};

type QuotePayload = { results: Array<{ symbol: string }> };

/** Twelve Data falsa: `/quote` e `/symbol_search` com os fixtures de `twelve-data/`. */
function twelveData(url: URL): Response {
  const symbol = url.searchParams.get("symbol") ?? "";
  const market = url.searchParams.get("mic_code") ?? url.searchParams.get("exchange") ?? "";
  const notFound = () => jsonResponse(fixture("twelve-data/error-404-symbol.json"), 404);
  if (url.pathname === "/quote") {
    if (symbol === "AAPL" && market === "NASDAQ")
      return jsonResponse(fixture("twelve-data/quote-aapl.json"));
    if (symbol === "SPY" && market === "ARCX")
      return jsonResponse(fixture("twelve-data/quote-spy.json"));
    return notFound();
  }
  if (url.pathname === "/symbol_search") {
    if (symbol === "AAPL") return jsonResponse(fixture("twelve-data/symbol-search-aapl.json"));
    if (symbol === "SPY") return jsonResponse(fixture("twelve-data/symbol-search-spy.json"));
    return jsonResponse({ data: [], status: "ok" });
  }
  return notFound();
}
type TickersPayload = { results: unknown[] };

/**
 * `fetch` falso que responde com os fixtures de `test/fixtures`, como se fosse a Brapi, a
 * Twelve Data, o Expo Push e o Resend. Registra as chamadas e pode simular a fonte fora do ar.
 */
export function fixtureFetch() {
  const calls: URL[] = [];
  const requests: RecordedRequest[] = [];
  /** Tickets que o Expo falso devolve como `DeviceNotRegistered` nos recibos. */
  const unregisteredTickets = new Set<string>();
  let ticketSeq = 0;
  let down = false;

  const expo = (path: string, body: unknown): Response => {
    if (path.endsWith("/send")) {
      const messages = body as Array<{ to: string }>;
      return jsonResponse({
        data: messages.map((message) =>
          message.to === UNREGISTERED_TOKEN
            ? {
                status: "error",
                message: `"${message.to}" is not a registered push notification recipient`,
                details: { error: "DeviceNotRegistered" },
              }
            : { status: "ok", id: `ticket-${++ticketSeq}` },
        ),
      });
    }
    const { ids } = body as { ids: string[] };
    return jsonResponse({
      data: Object.fromEntries(
        ids.map((id) => [
          id,
          unregisteredTickets.has(id)
            ? { status: "error", message: "x", details: { error: "DeviceNotRegistered" } }
            : { status: "ok" },
        ]),
      ),
    });
  };

  const quotes = (symbol: string): QuotePayload | null => {
    if (symbol === "PETR4") return fixture<QuotePayload>("brapi/quote-petr4.json");
    const both = fixture<QuotePayload>("brapi/quote-vale3-itub4.json");
    const results = both.results.filter((item) => item.symbol === symbol);
    return results.length > 0 ? { ...both, results } : null;
  };

  const route = (url: URL, body: unknown): Response => {
    const path = url.pathname.replace(/^\/api/, "");
    const symbols = url.searchParams.get("symbols") ?? "";
    if (url.host === "exp.host") return expo(url.pathname, body);
    if (url.host === "api.resend.com") return jsonResponse(fixture("resend/send-ok.json"));
    if (url.host === "api.twelvedata.com") return twelveData(url);
    switch (path) {
      case "/v2/stocks/quote": {
        const results = symbols.split(",").flatMap((symbol) => quotes(symbol)?.results ?? []);
        return results.length > 0 ? jsonResponse({ results }) : jsonResponse({ error: true }, 404);
      }
      case "/v2/stocks/historical":
        return symbols === "PETR4"
          ? jsonResponse(fixture("brapi/historical-petr4.json"))
          : jsonResponse({ error: true }, 404);
      case "/v2/stocks/dividends":
        return jsonResponse(fixture("brapi/dividends-petr4.json"));
      case "/v2/stocks/balance-sheet":
        return jsonResponse(fixture("brapi/balance-sheet-petr4.json"));
      case "/v2/macro": {
        const file = MACRO_FIXTURES[symbols];
        return file ? jsonResponse(fixture(file)) : jsonResponse({ error: true }, 404);
      }
      case "/v2/currency":
        return url.searchParams.get("currency") === "USD-BRL"
          ? jsonResponse(fixture("brapi/currency-usd-brl.json"))
          : jsonResponse({ error: true }, 404);
      case "/v2/currency/historical":
        return jsonResponse(fixture("brapi/currency-historical-usd-brl.json"));
      case "/v2/tickers": {
        if (url.searchParams.get("page") === "2")
          return jsonResponse(fixture("brapi/tickers-page-2.json"));
        const page = fixture<TickersPayload>("brapi/tickers-page-1.json");
        const petr = fixture<TickersPayload>("brapi/tickers-search-petr.json");
        return jsonResponse({ ...page, results: [...page.results, ...petr.results] });
      }
      default:
        return jsonResponse({ error: true }, 404);
    }
  };

  const fetchFn: FetchFn = (input, init) => {
    const url = new URL(input);
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push(url);
    requests.push({
      url,
      method: init?.method ?? "GET",
      headers: (init?.headers ?? {}) as Record<string, string>,
      body,
    });
    if (down) return Promise.reject(new TypeError("fetch failed"));
    return Promise.resolve(route(url, body));
  };

  return {
    fetchFn,
    calls,
    requests,
    unregisteredTickets,
    /** Requisições a um host (ex.: "exp.host"). */
    requestsTo: (host: string) => requests.filter((request) => request.url.host === host),
    /** Chamadas a um caminho (ex.: "/v2/stocks/quote"). */
    callsTo: (path: string) => calls.filter((url) => url.pathname.endsWith(path)),
    setDown: (value: boolean) => {
      down = value;
    },
  };
}

/** Símbolos que a lista de tickers falsa devolve (para limpar o catálogo depois do teste). */
export const FIXTURE_CATALOG_SYMBOLS = [
  "ITUB4",
  "KNRI11",
  "PETR4",
  "PETR3",
  "RECV3",
  "^BVSP",
  "BOVA11",
  "TAEE11",
];
