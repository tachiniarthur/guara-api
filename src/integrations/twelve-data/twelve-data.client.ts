import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { dec, toFixedText } from "@/shared/finance";
import { type FetchFn, HTTP_FETCH, UpstreamError, getJson, isUpstreamError, kindOf } from "../http";

/**
 * Twelve Data (https://twelvedata.com/docs, conferida em 2026-11): cotação de ações e ETFs
 * listados nos EUA. Autenticação pelo header `Authorization: apikey <KEY>` (nunca na URL).
 *
 * Cada `/quote` custa 1 crédito por símbolo e cada `/symbol_search`, 1 por chamada. O client só
 * faz HTTP: quem chama reserva os créditos antes (`CreditBudgetService`) e decide as novas
 * tentativas. Números chegam como texto e continuam texto decimal; `null` continua `null`.
 */

/** Bolsas dos EUA aceitas (ISO 10383): Nasdaq, NYSE, NYSE Arca, Cboe BZX e NYSE American. */
export const US_MIC_CODES = ["XNAS", "XNYS", "ARCX", "BATS", "XASE"] as const;
export type UsMicCode = (typeof US_MIC_CODES)[number];

export const isUsMicCode = (value: string | null | undefined): value is UsMicCode =>
  (US_MIC_CODES as readonly string[]).includes(value ?? "");

/**
 * A Twelve Data responde a Nasdaq pelo segmento (XNGS Global Select, XNMS Global Market, XNCM
 * Capital Market); aqui vale o MIC da bolsa (XNAS), o que o usuário conhece.
 */
const NASDAQ_SEGMENTS = new Set(["XNAS", "XNGS", "XNMS", "XNCM"]);

/** MIC da bolsa dos EUA a partir do que a Twelve Data manda, ou `null` fora dos EUA. */
export function toUsMicCode(value: string | null | undefined): UsMicCode | null {
  const mic = value?.trim().toUpperCase() ?? "";
  if (NASDAQ_SEGMENTS.has(mic)) return "XNAS";
  return isUsMicCode(mic) ? mic : null;
}

/** Filtro de bolsa da `/quote`: a Nasdaq vai pelo nome (os segmentos têm MIC próprio). */
const marketQuery = (micCode: UsMicCode): Record<string, string> =>
  micCode === "XNAS" ? { exchange: "NASDAQ" } : { mic_code: micCode };

/** Créditos que cada chamada consome (página de cada endpoint). */
export const TWELVE_DATA_CREDITS = { quote: 1, symbolSearch: 1 } as const;

export type TwelveDataInstrumentType = "stock" | "etf";

export interface TwelveDataQuote {
  symbol: string;
  micCode: UsMicCode;
  name: string | null;
  currency: string | null;
  /** Último preço (o `close` da barra do dia), texto decimal. */
  price: string | null;
  previousClose: string | null;
  /** Variação do dia em %, texto decimal com 2 casas. */
  changePercent: string | null;
  /** Momento da última negociação (`last_quote_at`, ou `timestamp` da barra). */
  asOf: Date | null;
  isMarketOpen: boolean | null;
}

export interface TwelveDataSymbol {
  symbol: string;
  name: string;
  exchange: string | null;
  micCode: UsMicCode;
  instrumentType: TwelveDataInstrumentType;
  currency: string;
}

export abstract class TwelveDataClient {
  /** Tem chave configurada? Sem chave, nenhuma chamada sai. */
  abstract readonly configured: boolean;
  /** Cotação do símbolo na bolsa. `null` quando a fonte não conhece o símbolo. */
  abstract getQuote(symbol: string, micCode: UsMicCode): Promise<TwelveDataQuote | null>;
  /** Ações e ETFs com esse ticker nas bolsas dos EUA. */
  abstract searchSymbol(symbol: string): Promise<TwelveDataSymbol[]>;
}

// ---------------------------------------------------------------------------------------------
// Formato das respostas (só os campos usados; tudo opcional: a API pode omitir ou mandar null).
// ---------------------------------------------------------------------------------------------

interface ErrorBody {
  status?: string | null;
  code?: number | null;
  message?: string | null;
}

interface QuoteBody extends ErrorBody {
  symbol?: string | null;
  name?: string | null;
  mic_code?: string | null;
  currency?: string | null;
  timestamp?: number | null;
  last_quote_at?: number | null;
  close?: string | null;
  previous_close?: string | null;
  percent_change?: string | null;
  is_market_open?: boolean | null;
}

interface SymbolSearchBody extends ErrorBody {
  data?: Array<{
    symbol?: string | null;
    instrument_name?: string | null;
    exchange?: string | null;
    mic_code?: string | null;
    instrument_type?: string | null;
    country?: string | null;
    currency?: string | null;
  }> | null;
}

const SERVICE = "twelve-data";
const DECIMAL = /^-?\d+(\.\d+)?$/;

const INSTRUMENT_TYPES: Record<string, TwelveDataInstrumentType> = {
  "Common Stock": "stock",
  ETF: "etf",
};

/** Texto decimal validado ("148.85001" → "148.85001"); qualquer outra coisa vira `null`. */
function toDecimalText(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return DECIMAL.test(text) ? dec(text).toString() : null;
}

const toText = (value: string | null | undefined): string | null =>
  value === null || value === undefined || value.trim() === "" ? null : value.trim();

function toDate(seconds: number | null | undefined): Date | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(seconds * 1000);
}

/** A Twelve Data às vezes manda o erro com HTTP 200: `{ status: "error", code, message }`. */
function throwIfError(body: ErrorBody): void {
  if (body.status !== "error") return;
  const code = typeof body.code === "number" ? body.code : 500;
  throw new UpstreamError(SERVICE, kindOf(code), code, `erro ${code}`);
}

export function toTwelveDataQuote(
  symbol: string,
  micCode: UsMicCode,
  body: QuoteBody,
): TwelveDataQuote {
  const price = toDecimalText(body.close);
  const changePercent = toDecimalText(body.percent_change);
  return {
    symbol: toText(body.symbol) ?? symbol,
    micCode,
    name: toText(body.name),
    currency: toText(body.currency),
    price: price !== null && dec(price).gt(0) ? price : null,
    previousClose: toDecimalText(body.previous_close),
    changePercent: changePercent === null ? null : toFixedText(changePercent, 2),
    asOf: toDate(body.last_quote_at) ?? toDate(body.timestamp),
    isMarketOpen: typeof body.is_market_open === "boolean" ? body.is_market_open : null,
  };
}

@Injectable()
export class HttpTwelveDataClient extends TwelveDataClient {
  private readonly baseUrl: string;
  private readonly apiKey: string | undefined;

  constructor(
    config: AppConfig,
    @Inject(HTTP_FETCH) private readonly fetchFn: FetchFn,
  ) {
    super();
    this.baseUrl = config.get("TWELVE_DATA_BASE_URL").replace(/\/$/, "");
    this.apiKey = config.get("TWELVE_DATA_API_KEY");
  }

  get configured(): boolean {
    return this.apiKey !== undefined;
  }

  async getQuote(symbol: string, micCode: UsMicCode): Promise<TwelveDataQuote | null> {
    try {
      const body = await this.get<QuoteBody>("/quote", { symbol, ...marketQuery(micCode) });
      throwIfError(body);
      return toTwelveDataQuote(symbol, micCode, body);
    } catch (error) {
      // 404: símbolo desconhecido; 400: símbolo inválido para a bolsa pedida.
      if (isUpstreamError(error, "not_found", "bad_request")) return null;
      throw error;
    }
  }

  async searchSymbol(symbol: string): Promise<TwelveDataSymbol[]> {
    const wanted = symbol.trim().toUpperCase();
    const body = await this.get<SymbolSearchBody>("/symbol_search", {
      symbol: wanted,
      outputsize: "30",
    });
    throwIfError(body);
    const found = new Map<string, TwelveDataSymbol>();
    for (const item of body.data ?? []) {
      const type = INSTRUMENT_TYPES[item.instrument_type ?? ""];
      const ticker = toText(item.symbol)?.toUpperCase();
      const micCode = toUsMicCode(item.mic_code);
      if (!type || ticker !== wanted || !micCode || found.has(micCode)) continue;
      found.set(micCode, {
        symbol: ticker,
        name: toText(item.instrument_name) ?? ticker,
        exchange: toText(item.exchange),
        micCode,
        instrumentType: type,
        currency: toText(item.currency) ?? "USD",
      });
    }
    return [...found.values()];
  }

  private get<T>(path: string, query: Record<string, string>): Promise<T> {
    if (!this.apiKey) {
      return Promise.reject(new UpstreamError(SERVICE, "auth", null, "sem TWELVE_DATA_API_KEY"));
    }
    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    return getJson<T>(this.fetchFn, SERVICE, url.toString(), {
      headers: { Authorization: `apikey ${this.apiKey}` },
    });
  }
}
