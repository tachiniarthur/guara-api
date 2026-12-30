/*
 * Formato das respostas da Brapi: só os campos usados e tudo opcional, porque a API pode omitir
 * ou mandar null.
 */

export interface Wrapped<T> {
  results?: { requestedSymbol?: string; symbol?: string; data?: T }[];
}

export interface QuoteData {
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

export interface RawPoint {
  date?: number | null;
  close?: number | null;
  adjustedClose?: number | null;
}

export interface CryptoCoin extends QuoteData {
  coin?: string;
  coinName?: string | null;
  historicalDataPrice?: RawPoint[] | null;
}

export interface CryptoPayload {
  coins?: CryptoCoin[];
}

export interface TickersPage {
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

export interface DividendsData {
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

export interface BalanceSheetItem {
  endDate?: string | null;
  totalAssets?: number | null;
  totalLiab?: number | null;
  shareholdersEquity?: number | null;
  totalStockholderEquity?: number | null;
  cash?: number | null;
}

/** Observação de uma série (taxa ou câmbio); o câmbio pode vir como texto. */
export interface RawRatePoint {
  date?: string | null;
  value?: number | string | null;
}

export interface MacroPayload {
  results?: Array<{
    series?: { slug?: string } | null;
    observations?: RawRatePoint[] | null;
  }> | null;
}

export interface CurrencyPayload {
  currency?: Array<{
    fromCurrency?: string | null;
    toCurrency?: string | null;
    bidPrice?: string | number | null;
    updatedAtTimestamp?: string | number | null;
    updatedAtDate?: string | null;
  }> | null;
}

export interface CurrencyHistoryPayload {
  results?: Array<{
    pair?: string | null;
    observations?: RawRatePoint[] | null;
  }> | null;
}
