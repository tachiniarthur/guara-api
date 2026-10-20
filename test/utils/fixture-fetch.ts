import type { FetchFn } from "@/integrations";
import { fixture, jsonResponse } from "../fixtures";

type QuotePayload = { results: Array<{ symbol: string }> };
type TickersPayload = { results: unknown[] };

/**
 * `fetch` falso que responde com os fixtures de `test/fixtures`, como se fosse a Brapi e o
 * SGS. Registra as chamadas e pode simular a fonte fora do ar.
 */
export function fixtureFetch() {
  const calls: URL[] = [];
  let down = false;

  const quotes = (symbol: string): QuotePayload | null => {
    if (symbol === "PETR4") return fixture<QuotePayload>("brapi/quote-petr4.json");
    const both = fixture<QuotePayload>("brapi/quote-vale3-itub4.json");
    const results = both.results.filter((item) => item.symbol === symbol);
    return results.length > 0 ? { ...both, results } : null;
  };

  const route = (url: URL): Response => {
    const path = url.pathname.replace(/^\/api/, "");
    const symbols = url.searchParams.get("symbols") ?? "";
    if (url.host === "api.bcb.gov.br") return jsonResponse(fixture("bcb/sgs-12-cdi.json"));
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

  const fetchFn: FetchFn = (input) => {
    const url = new URL(input);
    calls.push(url);
    if (down) return Promise.reject(new TypeError("fetch failed"));
    return Promise.resolve(route(url));
  };

  return {
    fetchFn,
    calls,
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
