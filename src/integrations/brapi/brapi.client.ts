import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { chunk } from "@/shared/collections";
import {
  type FetchFn,
  HTTP_FETCH,
  UpstreamError,
  type UpstreamErrorKind,
  getJson,
  isUpstreamError,
} from "../http";
import { Semaphore } from "../semaphore";
import {
  toCatalogEntries,
  toCryptoEntry,
  toCryptoQuotes,
  toCurrencyPoints,
  toCurrencyQuotes,
  toDividends,
  toLatestBalanceSheet,
  toMacroPoints,
  toPoints,
  toQuote,
} from "./brapi.mapping";
import type {
  BalanceSheetItem,
  CryptoPayload,
  CurrencyHistoryPayload,
  CurrencyPayload,
  DividendsData,
  MacroPayload,
  QuoteData,
  RawPoint,
  TickersPage,
  Wrapped,
} from "./brapi.responses";
import {
  BRAPI_CAPABILITIES,
  type BrapiBalanceSheet,
  type BrapiCapabilities,
  type BrapiCatalogEntry,
  type BrapiCurrencyPair,
  type BrapiCurrencyQuote,
  type BrapiDividends,
  type BrapiHistoryPoint,
  type BrapiHistoryRange,
  type BrapiMacroSeries,
  type BrapiPlan,
  type BrapiQuote,
  type BrapiRatePoint,
} from "./brapi.types";

/**
 * Brapi (https://brapi.dev, API v2, conferida em 2026-10): cotações, histórico, catálogo de
 * tickers da B3, proventos, balanço e séries de macroeconomia (CDI, Selic, IPCA; desde 05/11/2026
 * no lugar do SGS do Banco Central). Autenticação por `Authorization: Bearer <token>`; sem
 * token só funcionam os tickers de teste (PETR4, MGLU3, VALE3, ITUB4) e a lista de tickers.
 *
 * Preços chegam em reais como `number` e viram centavos inteiros aqui (via texto, sem float).
 * Datas de pregão viram "YYYY-MM-DD" no fuso de São Paulo.
 */
export abstract class BrapiClient {
  abstract readonly plan: BrapiPlan;
  abstract readonly capabilities: BrapiCapabilities;
  /** Ações, FIIs, ETFs, BDRs, units e índices. Tickers sem cotação ficam de fora. */
  abstract getQuotes(symbols: string[]): Promise<BrapiQuote[]>;
  /** Criptomoedas em BRL (planos pagos). */
  abstract getCryptoQuotes(coins: string[]): Promise<BrapiQuote[]>;
  /** Catálogo inteiro: tickers da B3, índices e (planos pagos) criptomoedas. */
  abstract listCatalog(): Promise<BrapiCatalogEntry[]>;
  /** Histórico diário em ordem cronológica. */
  abstract getHistory(symbol: string, range: BrapiHistoryRange): Promise<BrapiHistoryPoint[]>;
  abstract getCryptoHistory(coin: string, range: BrapiHistoryRange): Promise<BrapiHistoryPoint[]>;
  abstract getDividends(symbol: string): Promise<BrapiDividends>;
  abstract getLatestBalanceSheet(symbol: string): Promise<BrapiBalanceSheet | null>;
  /** Cotação do momento de cada par (pares sem cotação ficam de fora). */
  abstract getCurrencyQuotes(pairs: BrapiCurrencyPair[]): Promise<BrapiCurrencyQuote[]>;
  /**
   * Fechamento PTAX diário do par entre as datas (inclusive), em ordem cronológica. Sem ponto
   * em fim de semana e feriado.
   */
  abstract getCurrencyHistory(
    pair: BrapiCurrencyPair,
    from: string,
    to: string,
  ): Promise<BrapiRatePoint[]>;
  /** Pontos da série entre as datas (inclusive), "YYYY-MM-DD", em ordem cronológica. */
  abstract getMacroSeries(
    series: BrapiMacroSeries,
    from: string,
    to: string,
  ): Promise<BrapiRatePoint[]>;
}

const CATALOG_PAGE_SIZE = 2_000;
/** Bem acima do catálogo real: uma resposta errada da fonte não pode virar laço sem fim. */
const MAX_CATALOG_PAGES = 100;
const SERVICE = "brapi";
/** 400: o ticker não é ação (ex.: FII); 404: nada registrado. */
const NOT_A_STOCK: UpstreamErrorKind[] = ["not_found", "bad_request"];
const DAY_MS = 86_400_000;

@Injectable()
export class HttpBrapiClient extends BrapiClient {
  readonly plan: BrapiPlan;
  readonly capabilities: BrapiCapabilities;
  private readonly baseUrl: string;
  private readonly token: string | undefined;
  /** O limite de simultaneidade vale por token; aqui, por processo (HTTP e worker à parte). */
  private readonly slots: Semaphore;

  constructor(
    config: AppConfig,
    @Inject(HTTP_FETCH) private readonly fetchFn: FetchFn,
  ) {
    super();
    this.plan = config.get("BRAPI_PLAN");
    this.capabilities = BRAPI_CAPABILITIES[this.plan];
    this.baseUrl = config.get("BRAPI_BASE_URL").replace(/\/$/, "");
    this.token = config.get("BRAPI_TOKEN");
    this.slots = new Semaphore(this.capabilities.maxConcurrentRequests);
  }

  async getQuotes(symbols: string[]): Promise<BrapiQuote[]> {
    const batches = chunk([...new Set(symbols)], this.capabilities.maxSymbolsPerRequest);
    const results = await Promise.all(
      batches.map(async (batch) => {
        const body = await emptyWhen(
          ["not_found"],
          this.get<Wrapped<QuoteData>>("/v2/stocks/quote", { symbols: batch.join(",") }),
        );
        return (body?.results ?? []).flatMap((item) =>
          item.data && item.symbol
            ? [toQuote(item.requestedSymbol ?? item.symbol, item.symbol, item.data)]
            : [],
        );
      }),
    );
    return results.flat();
  }

  async getCryptoQuotes(coins: string[]): Promise<BrapiQuote[]> {
    if (!this.capabilities.crypto || coins.length === 0) return [];
    const batches = chunk([...new Set(coins)], this.capabilities.maxSymbolsPerRequest);
    const results = await Promise.all(
      batches.map(async (batch) => {
        const query = { coin: batch.join(","), currency: "BRL" };
        const body = await emptyWhen(["not_found"], this.get<CryptoPayload>("/v2/crypto", query));
        return toCryptoQuotes(body?.coins);
      }),
    );
    return results.flat();
  }

  async listCatalog(): Promise<BrapiCatalogEntry[]> {
    const entries = new Map<string, BrapiCatalogEntry>();
    for (let page = 1; ; page += 1) {
      if (page > MAX_CATALOG_PAGES) {
        throw new UpstreamError(SERVICE, "unavailable", null, "catálogo sem última página");
      }
      const body = await this.get<TickersPage>("/v2/tickers", {
        page: String(page),
        limit: String(CATALOG_PAGE_SIZE),
        sortBy: "symbol",
        sortOrder: "asc",
      });
      for (const entry of toCatalogEntries(body)) entries.set(entry.symbol, entry);
      if (!body.pagination?.hasNextPage) break;
    }

    if (this.capabilities.crypto) {
      const body = await this.get<{ coins?: string[] }>("/v2/crypto/available", {});
      for (const coin of body.coins ?? []) {
        if (!entries.has(coin)) entries.set(coin, toCryptoEntry(coin));
      }
    }
    return [...entries.values()];
  }

  async getHistory(symbol: string, range: BrapiHistoryRange): Promise<BrapiHistoryPoint[]> {
    const query = { symbols: symbol, range, interval: "1d" };
    const body = await emptyWhen(
      ["not_found"],
      this.get<Wrapped<{ historicalDataPrice?: RawPoint[] }>>("/v2/stocks/historical", query),
    );
    return toPoints(body?.results?.[0]?.data?.historicalDataPrice);
  }

  async getCryptoHistory(coin: string, range: BrapiHistoryRange): Promise<BrapiHistoryPoint[]> {
    if (!this.capabilities.crypto) throw this.notInPlan("crypto");
    const query = { coin, currency: "BRL", range, interval: "1d" };
    const body = await emptyWhen(["not_found"], this.get<CryptoPayload>("/v2/crypto", query));
    return toPoints(body?.coins?.[0]?.historicalDataPrice);
  }

  async getDividends(symbol: string): Promise<BrapiDividends> {
    if (!this.capabilities.dividends) throw this.notInPlan("dividends");
    const body = await emptyWhen(
      NOT_A_STOCK,
      this.get<Wrapped<DividendsData>>("/v2/stocks/dividends", { symbols: symbol }),
    );
    return toDividends(body?.results?.[0]?.data);
  }

  async getLatestBalanceSheet(symbol: string): Promise<BrapiBalanceSheet | null> {
    if (!this.capabilities.balanceSheet) throw this.notInPlan("balance-sheet");
    const query = { symbols: symbol, period: "annual" };
    const body = await emptyWhen(
      NOT_A_STOCK,
      this.get<Wrapped<BalanceSheetItem[] | null>>("/v2/stocks/balance-sheet", query),
    );
    return toLatestBalanceSheet(body?.results?.[0]?.data ?? []);
  }

  async getMacroSeries(
    series: BrapiMacroSeries,
    from: string,
    to: string,
  ): Promise<BrapiRatePoint[]> {
    if (!this.capabilities.macro) throw this.notInPlan("macro");
    const query = { symbols: series, ...periodQuery(from, to) };
    const body = await this.get<MacroPayload>("/v2/macro", query);
    const result = (body.results ?? []).find((item) => item.series?.slug === series);
    return toMacroPoints(result?.observations, { from, to });
  }

  async getCurrencyQuotes(pairs: BrapiCurrencyPair[]): Promise<BrapiCurrencyQuote[]> {
    if (!this.capabilities.currency) throw this.notInPlan("currency");
    if (pairs.length === 0) return [];
    const query = { currency: [...new Set(pairs)].join(",") };
    return toCurrencyQuotes(await this.get<CurrencyPayload>("/v2/currency", query));
  }

  async getCurrencyHistory(
    pair: BrapiCurrencyPair,
    from: string,
    to: string,
  ): Promise<BrapiRatePoint[]> {
    if (!this.capabilities.currency) throw this.notInPlan("currency");
    const query = { currency: pair, ...periodQuery(from, to) };
    const body = await this.get<CurrencyHistoryPayload>("/v2/currency/historical", query);
    const result = (body.results ?? []).find((item) => item.pair === pair);
    return toCurrencyPoints(result?.observations, { from, to });
  }

  private notInPlan(feature: string): UpstreamError {
    return new UpstreamError(SERVICE, "plan", null, `${feature} não está no plano ${this.plan}`);
  }

  private get<T>(path: string, query: Record<string, string>): Promise<T> {
    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const headers: Record<string, string> = this.token
      ? { Authorization: `Bearer ${this.token}` }
      : {};
    return this.slots.run(() =>
      getJson<T>(this.fetchFn, SERVICE, url.toString(), { headers, forbiddenKind: "plan" }),
    );
  }
}

/** `null` no lugar dos erros que só querem dizer "a fonte não tem este dado". */
async function emptyWhen<T>(kinds: UpstreamErrorKind[], request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (isUpstreamError(error, ...kinds)) return null;
    throw error;
  }
}

/** Período de uma série. Sem `limit` a Brapi devolve só 20 pontos: pede um por dia, com folga. */
function periodQuery(from: string, to: string): Record<string, string> {
  const days = Math.ceil(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  );
  return {
    startDate: from,
    endDate: to,
    sortOrder: "asc",
    limit: String(Math.max(days + 2, 1)),
  };
}
