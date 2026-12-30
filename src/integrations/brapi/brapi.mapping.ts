import { dayKeyInSaoPaulo } from "@/shared/dates";
import { dec, reaisToCents, toFixedText } from "@/shared/finance";
import type {
  BalanceSheetItem,
  CryptoCoin,
  CurrencyPayload,
  DividendsData,
  QuoteData,
  RawPoint,
  RawRatePoint,
  TickersPage,
} from "./brapi.responses";
import type {
  BrapiAssetType,
  BrapiBalanceSheet,
  BrapiCatalogEntry,
  BrapiCurrencyQuote,
  BrapiDividends,
  BrapiHistoryPoint,
  BrapiQuote,
  BrapiRatePoint,
} from "./brapi.types";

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

/**
 * Preço em centavos. Uma moeda que vale menos de meio centavo não cabe em centavos: fica sem
 * cotação (`null`) em vez de aparecer valendo zero.
 */
function toPriceCents(price: number | null | undefined): number | null {
  const cents = reaisToCents(price);
  return cents === 0 && price ? null : cents;
}

export function toQuote(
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
    priceCents: toPriceCents(data.regularMarketPrice),
    previousCloseCents: reaisToCents(data.regularMarketPreviousClose),
    dayHighCents: reaisToCents(data.regularMarketDayHigh),
    dayLowCents: reaisToCents(data.regularMarketDayLow),
    week52HighCents: reaisToCents(data.fiftyTwoWeekHigh),
    week52LowCents: reaisToCents(data.fiftyTwoWeekLow),
    changePercent: toPercent(data.regularMarketChangePercent),
    quotedAt: quotedAt && !Number.isNaN(quotedAt.getTime()) ? quotedAt : null,
  };
}

export function toPoints(raw: RawPoint[] | null | undefined): BrapiHistoryPoint[] {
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

export const toCryptoQuotes = (coins: CryptoCoin[] | undefined): BrapiQuote[] =>
  (coins ?? []).flatMap((coin) =>
    coin.coin ? [toQuote(coin.coin, coin.coin, coin, coin.coinName)] : [],
  );

/** Ativo sem os detalhes que só os tickers da B3 têm (índice, criptomoeda). */
const plainCatalogEntry = (
  symbol: string,
  name: string,
  assetType: BrapiAssetType,
): BrapiCatalogEntry => ({
  symbol,
  name,
  longName: null,
  assetType,
  sector: null,
  logoUrl: null,
  currency: "BRL",
  isActive: true,
});

export const toCryptoEntry = (coin: string): BrapiCatalogEntry =>
  plainCatalogEntry(coin, coin, "crypto");

/** Tickers e índices de uma página do catálogo. */
export function toCatalogEntries(page: TickersPage): BrapiCatalogEntry[] {
  const tickers = (page.results ?? []).flatMap((item) =>
    item.symbol
      ? [
          {
            symbol: item.symbol,
            name: toText(item.name) ?? item.symbol,
            longName: toText(item.longName),
            assetType: SUBTYPE_TO_ASSET[item.subType ?? ""] ?? "stock",
            sector: toText(item.sector),
            logoUrl: toText(item.logoUrl),
            currency: item.currency ?? "BRL",
            isActive: item.isActive ?? true,
          },
        ]
      : [],
  );
  const indexes = (page.indexes ?? []).flatMap((index) =>
    index.symbol
      ? [plainCatalogEntry(index.symbol, toText(index.name) ?? index.symbol, "index")]
      : [],
  );
  return [...tickers, ...indexes];
}

export function toDividends(data: DividendsData | undefined): BrapiDividends {
  return {
    cash: (data?.cashDividends ?? []).flatMap((item) => {
      const ratePerShare = toDecimalText(item.rate);
      if (ratePerShare === null) return [];
      return [
        {
          label: item.label ?? "PROVENTO",
          ratePerShare,
          lastDatePrior: toDay(item.lastDatePrior),
          exDate: toDay(item.exDate),
          paymentDate: toDay(item.paymentDate),
          relatedTo: toText(item.relatedTo),
        },
      ];
    }),
    events: (data?.stockDividends ?? []).flatMap((item) => {
      const factor = toDecimalText(item.factor);
      if (factor === null) return [];
      return [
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
}

/** O balanço do período mais recente; `null` sem nenhum com data. */
export function toLatestBalanceSheet(items: BalanceSheetItem[]): BrapiBalanceSheet | null {
  let latest: (BalanceSheetItem & { endDate: string }) | null = null;
  for (const item of items) {
    const { endDate } = item;
    if (endDate && (latest === null || endDate > latest.endDate)) latest = { ...item, endDate };
  }
  if (!latest) return null;
  return {
    endDate: latest.endDate.slice(0, 10),
    totalAssetsCents: reaisToCents(latest.totalAssets),
    totalLiabilitiesCents: reaisToCents(latest.totalLiab),
    equityCents: reaisToCents(latest.shareholdersEquity ?? latest.totalStockholderEquity),
    cashCents: reaisToCents(latest.cash),
  };
}

export function toCurrencyQuotes(body: CurrencyPayload): BrapiCurrencyQuote[] {
  return (body.currency ?? []).flatMap((item) => {
    const bid = toPositiveDecimalText(item.bidPrice);
    if (!item.fromCurrency || !item.toCurrency || bid === null) return [];
    return [
      {
        pair: `${item.fromCurrency}-${item.toCurrency}` as const,
        bid,
        quotedAt: toInstant(item.updatedAtTimestamp, item.updatedAtDate),
      },
    ];
  });
}

/** Pontos entre `from` e `to` (inclusive), em ordem cronológica. */
function toRatePoints(
  observations: RawRatePoint[] | null | undefined,
  period: { from: string; to: string },
  toValue: (value: RawRatePoint["value"]) => string | null,
): BrapiRatePoint[] {
  const points = (observations ?? []).flatMap((point) => {
    const date = point.date ? /^(\d{4}-\d{2}-\d{2})/.exec(point.date)?.[1] : undefined;
    const value = toValue(point.value);
    return date && value !== null && date >= period.from && date <= period.to
      ? [{ date, value }]
      : [];
  });
  return points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Taxa de macroeconomia: pode ser zero ou negativa (deflação). */
export const toMacroPoints = (
  observations: RawRatePoint[] | null | undefined,
  period: { from: string; to: string },
): BrapiRatePoint[] =>
  toRatePoints(observations, period, (value) =>
    typeof value === "number" ? toDecimalText(value) : null,
  );

/** Câmbio: só valores acima de zero. */
export const toCurrencyPoints = (
  observations: RawRatePoint[] | null | undefined,
  period: { from: string; to: string },
): BrapiRatePoint[] => toRatePoints(observations, period, toPositiveDecimalText);
