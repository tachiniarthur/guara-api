import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { dec, reaisToCents, toFixedText } from "@/shared/finance";
import { type FetchFn, HTTP_FETCH, UpstreamError, getJson, isUpstreamError } from "../http";

/**
 * Brapi (https://brapi.dev, API v2, conferida em 2026-10): cotações, histórico, catálogo de
 * tickers da B3, proventos, balanço e séries de macroeconomia (CDI, Selic, IPCA; desde 05/11/2026
 * no lugar do SGS do Banco Central). Autenticação por `Authorization: Bearer <token>`; sem
 * token só funcionam os tickers de teste (PETR4, MGLU3, VALE3, ITUB4) e a lista de tickers.
 *
 * Preços chegam em reais como `number` e viram centavos inteiros aqui (via texto, sem float).
 * Datas de pregão viram "YYYY-MM-DD" no fuso de São Paulo.
 */

export const BRAPI_PLANS = ["free", "startup", "pro"] as const;
export type BrapiPlan = (typeof BRAPI_PLANS)[number];

export const BRAPI_HISTORY_RANGES = ["1mo", "3mo", "6mo", "1y", "2y", "5y", "max"] as const;
export type BrapiHistoryRange = (typeof BRAPI_HISTORY_RANGES)[number];

/** O que cada plano libera (página de preços e descrições dos endpoints, 2026-10). */
export interface BrapiCapabilities {
  maxSymbolsPerRequest: number;
  /** Chamadas simultâneas aceitas (por token). O client respeita isso dentro do processo. */
  maxConcurrentRequests: number;
  /** De quanto em quanto tempo a Brapi atualiza as cotações neste plano, em segundos. */
  quoteRefreshSeconds: number;
  /** Maior `range` de histórico diário aceito. */
  maxHistoryRange: BrapiHistoryRange;
  dividends: boolean;
  balanceSheet: boolean;
  crypto: boolean;
  /** Séries de macroeconomia (`/v2/macro`): CDI, Selic, IPCA. Só a partir do Startup. */
  macro: boolean;
  /** Câmbio (`/v2/currency` e `/v2/currency/historical`), pares diretos como USD-BRL. */
  currency: boolean;
}

export const BRAPI_CAPABILITIES: Record<BrapiPlan, BrapiCapabilities> = {
  free: {
    maxSymbolsPerRequest: 1,
    maxConcurrentRequests: 1,
    quoteRefreshSeconds: 30 * 60,
    maxHistoryRange: "3mo",
    dividends: false,
    balanceSheet: false,
    crypto: false,
    macro: false,
    currency: false,
  },
  startup: {
    maxSymbolsPerRequest: 10,
    maxConcurrentRequests: 4,
    quoteRefreshSeconds: 15 * 60,
    maxHistoryRange: "1y",
    dividends: true,
    balanceSheet: true,
    crypto: true,
    macro: true,
    currency: true,
  },
  pro: {
    maxSymbolsPerRequest: 20,
    maxConcurrentRequests: 16,
    quoteRefreshSeconds: 5 * 60,
    maxHistoryRange: "max",
    dividends: true,
    balanceSheet: true,
    crypto: true,
    macro: true,
    currency: true,
  },
};

export type BrapiAssetType = "stock" | "unit" | "fii" | "etf" | "bdr" | "fund" | "index" | "crypto";

export interface BrapiCatalogEntry {
  symbol: string;
  name: string;
  longName: string | null;
  assetType: BrapiAssetType;
  sector: string | null;
  logoUrl: string | null;
  currency: string;
  isActive: boolean;
}

export interface BrapiQuote {
  /** Ticker pedido (pode ter sido trocado pelo atual, ver `symbol`). */
  requestedSymbol: string;
  symbol: string;
  name: string | null;
  currency: string;
  priceCents: number | null;
  previousCloseCents: number | null;
  dayHighCents: number | null;
  dayLowCents: number | null;
  week52HighCents: number | null;
  week52LowCents: number | null;
  /** Variação do dia em porcentagem, string decimal ("-2.82"). */
  changePercent: string | null;
  quotedAt: Date | null;
}

export interface BrapiHistoryPoint {
  /** Dia do pregão, "YYYY-MM-DD" em SP. */
  date: string;
  closeCents: number | null;
  /** Fechamento ajustado por proventos e desdobramentos, em reais (string decimal). */
  adjustedClose: string | null;
}

export interface BrapiCashDividend {
  /** "DIVIDENDO", "JCP"... como a Brapi manda. */
  label: string;
  /** Valor por ação em reais, string decimal (tem mais de duas casas). */
  ratePerShare: string;
  lastDatePrior: string | null;
  exDate: string | null;
  paymentDate: string | null;
  relatedTo: string | null;
}

export interface BrapiCorporateEvent {
  /** "DESDOBRAMENTO", "GRUPAMENTO", "BONIFICAÇÃO"... */
  label: string;
  factor: string;
  description: string | null;
  lastDatePrior: string | null;
  exDate: string | null;
}

export interface BrapiDividends {
  cash: BrapiCashDividend[];
  events: BrapiCorporateEvent[];
}

export interface BrapiBalanceSheet {
  /** Encerramento do período, "YYYY-MM-DD". */
  endDate: string;
  totalAssetsCents: number | null;
  totalLiabilitiesCents: number | null;
  equityCents: number | null;
  cashCents: number | null;
}

/**
 * Séries de macroeconomia usadas (`/v2/macro`): `cdi` em % ao dia ("0.050788"), `selic` (meta do
 * Copom) em % ao ano e `ipca12m` (IPCA acumulado em 12 meses) em %.
 */
export type BrapiMacroSeries = "cdi" | "selic" | "ipca12m";

export interface BrapiRatePoint {
  /** "YYYY-MM-DD". */
  date: string;
  /** Valor como a Brapi publica, string decimal. */
  value: string;
}

/** Par de moedas no formato da Brapi, origem-destino ("USD-BRL"). */
export type BrapiCurrencyPair = `${string}-${string}`;

export interface BrapiCurrencyQuote {
  pair: BrapiCurrencyPair;
  /** Preço de compra (quanto se recebe na moeda de destino por 1 da origem), texto decimal. */
  bid: string;
  quotedAt: Date | null;
}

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

// ---------------------------------------------------------------------------------------------
// Formato das respostas (só os campos usados; tudo opcional: a API pode omitir ou mandar null).
// ---------------------------------------------------------------------------------------------

interface Wrapped<T> {
  results?: { requestedSymbol?: string; symbol?: string; data?: T }[];
}

interface QuoteData {
  shortName?: string | null;
  longName?: string | null;
  currency?: string | null;
  regularMarketPrice?: number | null;
  regularMarketPreviousClose?: number | null;
  regularMarketDayHigh?: number | null;
  regularMarketDayLow?: number | null;
  regularMarketChangePercent?: number | null;
  /** ISO nas ações; a documentação de cripto não fixa o formato (ISO ou segundos unix). */
  regularMarketTime?: string | number | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
}

interface RawPoint {
  date?: number | null;
  close?: number | null;
  adjustedClose?: number | null;
}

interface CryptoCoin extends QuoteData {
  coin?: string;
  coinName?: string | null;
  historicalDataPrice?: RawPoint[] | null;
}

interface TickersPage {
  results?: {
    symbol?: string;
    name?: string | null;
    longName?: string | null;
    subType?: string | null;
    sector?: string | null;
    isActive?: boolean | null;
    logoUrl?: string | null;
    currency?: string | null;
  }[];
  indexes?: { symbol?: string; name?: string | null }[];
  pagination?: { hasNextPage?: boolean };
}

interface DividendsData {
  cashDividends?: {
    label?: string | null;
    rate?: number | null;
    lastDatePrior?: string | null;
    exDate?: string | null;
    paymentDate?: string | null;
    relatedTo?: string | null;
  }[];
  stockDividends?: {
    label?: string | null;
    factor?: number | null;
    completeFactor?: string | null;
    lastDatePrior?: string | null;
    exDate?: string | null;
  }[];
}

interface BalanceSheetItem {
  endDate?: string | null;
  totalAssets?: number | null;
  totalLiab?: number | null;
  shareholdersEquity?: number | null;
  totalStockholderEquity?: number | null;
  cash?: number | null;
}

const SUBTYPE_TO_ASSET: Record<string, BrapiAssetType> = {
  stock: "stock",
  unit: "unit",
  fii: "fii",
  etf: "etf",
  bdr: "bdr",
  "fi-infra": "fund",
  "fi-agro": "fund",
  fip: "fund",
  fidc: "fund",
};

interface MacroPayload {
  results?: Array<{
    series?: { slug?: string } | null;
    observations?: Array<{ date?: string | null; value?: number | null }> | null;
  }> | null;
}

interface CurrencyPayload {
  currency?: Array<{
    fromCurrency?: string | null;
    toCurrency?: string | null;
    bidPrice?: string | number | null;
    updatedAtTimestamp?: string | number | null;
    updatedAtDate?: string | null;
  }> | null;
}

interface CurrencyHistoryPayload {
  results?: Array<{
    pair?: string | null;
    observations?: Array<{ date?: string | null; value?: number | string | null }> | null;
  }> | null;
}

const CATALOG_PAGE_SIZE = 2000;
const SERVICE = "brapi";

const toDay = (value: string | number | null | undefined): string | null => {
  if (value === null || value === undefined || value === "") return null;
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : dayKeyInSaoPaulo(date);
};
const toText = (value: string | null | undefined): string | null =>
  value === null || value === undefined || value.trim() === "" ? null : value;
const toPercent = (value: number | null | undefined): string | null =>
  typeof value === "number" && Number.isFinite(value) ? toFixedText(value, 2) : null;
const toDecimalText = (value: number | null | undefined): string | null =>
  typeof value === "number" && Number.isFinite(value) ? dec(value).toString() : null;
/** Número que a Brapi manda como texto ("5.4321") ou como número; inválido ou ≤ 0 vira `null`. */
function toPositiveDecimalText(value: string | number | null | undefined): string | null {
  if (typeof value === "number") return value > 0 ? toDecimalText(value) : null;
  if (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value.trim())) return null;
  const parsed = dec(value.trim());
  return parsed.gt(0) ? parsed.toString() : null;
}
/** Momento da cotação: segundos unix (número ou texto) ou data ISO. */
function toInstant(seconds: string | number | null | undefined, iso: string | null | undefined) {
  const unix = typeof seconds === "string" && /^\d+$/.test(seconds) ? Number(seconds) : seconds;
  const date =
    typeof unix === "number" && unix > 0 ? new Date(unix * 1000) : iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/** Fila simples: no máximo `limit` tarefas ao mesmo tempo, na ordem de chegada. */
export class Semaphore {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly limit: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.active += 1;
    }
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active -= 1;
    }
  }
}

function toQuote(
  requestedSymbol: string,
  symbol: string,
  data: QuoteData,
  name?: string | null,
): BrapiQuote {
  const time = data.regularMarketTime;
  const quotedAt =
    time === null || time === undefined || time === ""
      ? null
      : new Date(typeof time === "number" ? time * 1000 : time);
  return {
    requestedSymbol,
    symbol,
    name: toText(name ?? data.longName ?? data.shortName),
    currency: data.currency ?? "BRL",
    priceCents: reaisToCents(data.regularMarketPrice),
    previousCloseCents: reaisToCents(data.regularMarketPreviousClose),
    dayHighCents: reaisToCents(data.regularMarketDayHigh),
    dayLowCents: reaisToCents(data.regularMarketDayLow),
    week52HighCents: reaisToCents(data.fiftyTwoWeekHigh),
    week52LowCents: reaisToCents(data.fiftyTwoWeekLow),
    changePercent: toPercent(data.regularMarketChangePercent),
    quotedAt: quotedAt && !Number.isNaN(quotedAt.getTime()) ? quotedAt : null,
  };
}

function toPoints(raw: RawPoint[] | null | undefined): BrapiHistoryPoint[] {
  const points: BrapiHistoryPoint[] = [];
  for (const point of raw ?? []) {
    const date = toDay(point.date);
    if (!date) continue;
    points.push({
      date,
      closeCents: reaisToCents(point.close),
      adjustedClose: toDecimalText(point.adjustedClose),
    });
  }
  // A Brapi devolve do mais recente para o mais antigo por padrão.
  return points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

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
        try {
          const body = await this.get<Wrapped<QuoteData>>("/v2/stocks/quote", {
            symbols: batch.join(","),
          });
          return (body.results ?? []).flatMap((item) =>
            item.data && item.symbol
              ? [toQuote(item.requestedSymbol ?? item.symbol, item.symbol, item.data)]
              : [],
          );
        } catch (error) {
          // 404: nenhum ticker do lote tem cotação.
          if (isUpstreamError(error, "not_found")) return [];
          throw error;
        }
      }),
    );
    return results.flat();
  }

  async getCryptoQuotes(coins: string[]): Promise<BrapiQuote[]> {
    if (!this.capabilities.crypto || coins.length === 0) return [];
    const batches = chunk([...new Set(coins)], this.capabilities.maxSymbolsPerRequest);
    const results = await Promise.all(
      batches.map(async (batch) => {
        const body = await this.get<{ coins?: CryptoCoin[] }>("/v2/crypto", {
          coin: batch.join(","),
          currency: "BRL",
        });
        return (body.coins ?? []).flatMap((coin) =>
          coin.coin ? [toQuote(coin.coin, coin.coin, coin, coin.coinName)] : [],
        );
      }),
    );
    return results.flat();
  }

  async listCatalog(): Promise<BrapiCatalogEntry[]> {
    const entries = new Map<string, BrapiCatalogEntry>();
    for (let page = 1; ; page += 1) {
      const body = await this.get<TickersPage>("/v2/tickers", {
        page: String(page),
        limit: String(CATALOG_PAGE_SIZE),
        sortBy: "symbol",
        sortOrder: "asc",
      });
      for (const item of body.results ?? []) {
        if (!item.symbol) continue;
        entries.set(item.symbol, {
          symbol: item.symbol,
          name: toText(item.name) ?? item.symbol,
          longName: toText(item.longName),
          assetType: SUBTYPE_TO_ASSET[item.subType ?? ""] ?? "stock",
          sector: toText(item.sector),
          logoUrl: toText(item.logoUrl),
          currency: item.currency ?? "BRL",
          isActive: item.isActive ?? true,
        });
      }
      for (const index of body.indexes ?? []) {
        if (!index.symbol) continue;
        entries.set(index.symbol, {
          symbol: index.symbol,
          name: toText(index.name) ?? index.symbol,
          longName: null,
          assetType: "index",
          sector: null,
          logoUrl: null,
          currency: "BRL",
          isActive: true,
        });
      }
      if (!body.pagination?.hasNextPage) break;
    }

    if (this.capabilities.crypto) {
      const body = await this.get<{ coins?: string[] }>("/v2/crypto/available", {});
      for (const coin of body.coins ?? []) {
        if (entries.has(coin)) continue;
        entries.set(coin, {
          symbol: coin,
          name: coin,
          longName: null,
          assetType: "crypto",
          sector: null,
          logoUrl: null,
          currency: "BRL",
          isActive: true,
        });
      }
    }
    return [...entries.values()];
  }

  async getHistory(symbol: string, range: BrapiHistoryRange): Promise<BrapiHistoryPoint[]> {
    try {
      const body = await this.get<Wrapped<{ historicalDataPrice?: RawPoint[] }>>(
        "/v2/stocks/historical",
        {
          symbols: symbol,
          range,
          interval: "1d",
        },
      );
      return toPoints(body.results?.[0]?.data?.historicalDataPrice);
    } catch (error) {
      if (isUpstreamError(error, "not_found")) return [];
      throw error;
    }
  }

  async getCryptoHistory(coin: string, range: BrapiHistoryRange): Promise<BrapiHistoryPoint[]> {
    if (!this.capabilities.crypto) throw this.notInPlan("crypto");
    const body = await this.get<{ coins?: CryptoCoin[] }>("/v2/crypto", {
      coin,
      currency: "BRL",
      range,
      interval: "1d",
    });
    return toPoints(body.coins?.[0]?.historicalDataPrice);
  }

  async getDividends(symbol: string): Promise<BrapiDividends> {
    if (!this.capabilities.dividends) throw this.notInPlan("dividends");
    try {
      const body = await this.get<Wrapped<DividendsData>>("/v2/stocks/dividends", {
        symbols: symbol,
      });
      const data = body.results?.[0]?.data;
      return {
        cash: (data?.cashDividends ?? []).flatMap((item) => {
          const rate = toDecimalText(item.rate);
          return rate === null
            ? []
            : [
                {
                  label: item.label ?? "PROVENTO",
                  ratePerShare: rate,
                  lastDatePrior: toDay(item.lastDatePrior),
                  exDate: toDay(item.exDate),
                  paymentDate: toDay(item.paymentDate),
                  relatedTo: toText(item.relatedTo),
                },
              ];
        }),
        events: (data?.stockDividends ?? []).flatMap((item) => {
          const factor = toDecimalText(item.factor);
          return factor === null
            ? []
            : [
                {
                  label: item.label ?? "EVENTO",
                  factor,
                  description: toText(item.completeFactor),
                  lastDatePrior: toDay(item.lastDatePrior),
                  exDate: toDay(item.exDate),
                },
              ];
        }),
      };
    } catch (error) {
      // 400: o ticker não é ação (ex.: FII); 404: sem proventos registrados.
      if (isUpstreamError(error, "not_found", "bad_request")) return { cash: [], events: [] };
      throw error;
    }
  }

  async getLatestBalanceSheet(symbol: string): Promise<BrapiBalanceSheet | null> {
    if (!this.capabilities.balanceSheet) throw this.notInPlan("balance-sheet");
    try {
      const body = await this.get<Wrapped<BalanceSheetItem[] | null>>("/v2/stocks/balance-sheet", {
        symbols: symbol,
        period: "annual",
      });
      const items = (body.results?.[0]?.data ?? []).filter((item) => item.endDate);
      items.sort((a, b) => (a.endDate! < b.endDate! ? 1 : -1));
      const latest = items[0];
      if (!latest?.endDate) return null;
      return {
        endDate: latest.endDate.slice(0, 10),
        totalAssetsCents: reaisToCents(latest.totalAssets),
        totalLiabilitiesCents: reaisToCents(latest.totalLiab),
        equityCents: reaisToCents(latest.shareholdersEquity ?? latest.totalStockholderEquity),
        cashCents: reaisToCents(latest.cash),
      };
    } catch (error) {
      if (isUpstreamError(error, "not_found", "bad_request")) return null;
      throw error;
    }
  }

  async getMacroSeries(
    series: BrapiMacroSeries,
    from: string,
    to: string,
  ): Promise<BrapiRatePoint[]> {
    if (!this.capabilities.macro) throw this.notInPlan("macro");
    // Sem `limit` a Brapi devolve só 20 pontos: pede um por dia do intervalo, com folga.
    const days = Math.ceil(
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
    );
    const body = await this.get<MacroPayload>("/v2/macro", {
      symbols: series,
      startDate: from,
      endDate: to,
      sortOrder: "asc",
      limit: String(Math.max(days + 2, 1)),
    });
    const result = (body.results ?? []).find((item) => item.series?.slug === series);
    return (result?.observations ?? []).flatMap((point) => {
      const date = point.date ? /^(\d{4}-\d{2}-\d{2})/.exec(point.date)?.[1] : undefined;
      const value = toDecimalText(point.value);
      return date && value !== null && date >= from && date <= to ? [{ date, value }] : [];
    });
  }

  async getCurrencyQuotes(pairs: BrapiCurrencyPair[]): Promise<BrapiCurrencyQuote[]> {
    if (!this.capabilities.currency) throw this.notInPlan("currency");
    if (pairs.length === 0) return [];
    const body = await this.get<CurrencyPayload>("/v2/currency", {
      currency: [...new Set(pairs)].join(","),
    });
    return (body.currency ?? []).flatMap((item) => {
      const bid = toPositiveDecimalText(item.bidPrice);
      if (!item.fromCurrency || !item.toCurrency || bid === null) return [];
      return [
        {
          pair: `${item.fromCurrency}-${item.toCurrency}`,
          bid,
          quotedAt: toInstant(item.updatedAtTimestamp, item.updatedAtDate),
        },
      ];
    });
  }

  async getCurrencyHistory(
    pair: BrapiCurrencyPair,
    from: string,
    to: string,
  ): Promise<BrapiRatePoint[]> {
    if (!this.capabilities.currency) throw this.notInPlan("currency");
    const days = Math.ceil(
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
    );
    const body = await this.get<CurrencyHistoryPayload>("/v2/currency/historical", {
      currency: pair,
      startDate: from,
      endDate: to,
      sortOrder: "asc",
      limit: String(Math.max(days + 2, 1)),
    });
    const result = (body.results ?? []).find((item) => item.pair === pair);
    const points = (result?.observations ?? []).flatMap((point) => {
      const date = point.date ? /^(\d{4}-\d{2}-\d{2})/.exec(point.date)?.[1] : undefined;
      const value = toPositiveDecimalText(point.value);
      return date && value !== null && date >= from && date <= to ? [{ date, value }] : [];
    });
    return points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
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
