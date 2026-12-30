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
