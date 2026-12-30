import type { QuoteInBrl } from "@/modules/market/prices";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import {
  type AssetClass,
  type PortfolioValuation,
  type PositionForValuation,
  type QuoteForValuation,
  quoteKey,
  valuePortfolio,
} from "@/shared/portfolio";
import type { PositionRow } from "./investments.repository";

type Listing = Pick<PositionRow, "symbol" | "micCode">;

/** Cotações da carteira por `quoteKey(ticker, bolsa)`, na tela e na foto diária. */
export interface PortfolioQuotes {
  forValuation: Map<string, QuoteForValuation | null>;
  /** Cotação em centavos de real da posição (B3 pelo ticker; EUA já convertida). */
  priceOf: (row: Listing) => number | null;
  /** Ativos dos EUA: cotação em US$ e câmbio. */
  foreign: Map<string, QuoteInBrl | null>;
}

/** Cotação da B3, em reais. */
export interface DomesticQuote {
  symbol: string;
  priceCents: number | null;
  quotedAt: string | null;
}

/** Posições com ticker da B3 (sem bolsa de fora). */
export function domesticRows<Row extends Listing>(
  rows: readonly Row[],
): Array<Row & { symbol: string }> {
  return rows.flatMap((row) =>
    row.symbol && !row.micCode ? [{ ...row, symbol: row.symbol }] : [],
  );
}

/** Tickers de bolsas de fora, com a bolsa. */
export function foreignListings(
  rows: readonly Listing[],
): Array<{ symbol: string; micCode: string }> {
  return rows.flatMap(({ symbol, micCode }) => (symbol && micCode ? [{ symbol, micCode }] : []));
}

export function toPortfolioQuotes(
  domestic: readonly DomesticQuote[],
  foreign: Map<string, QuoteInBrl | null>,
): PortfolioQuotes {
  const forValuation = new Map<string, QuoteForValuation | null>();
  for (const { symbol, priceCents, quotedAt } of domestic) {
    forValuation.set(symbol, {
      priceCents,
      quotedOn: quotedAt ? dayKeyInSaoPaulo(quotedAt) : null,
    });
  }
  for (const [key, found] of foreign) {
    forValuation.set(key, {
      priceCents: found?.priceBrlCents ?? null,
      quotedOn: found?.quote.asOf ? dayKeyInSaoPaulo(found.quote.asOf) : null,
    });
  }
  return {
    forValuation,
    foreign,
    priceOf: ({ symbol, micCode }) =>
      symbol ? (forValuation.get(quoteKey(symbol, micCode))?.priceCents ?? null) : null,
  };
}

export function valueRows(
  rows: readonly PositionRow[],
  quotes: PortfolioQuotes["forValuation"],
): PortfolioValuation {
  return valuePortfolio(rows.map(toValuationInput), quotes);
}

function toValuationInput(row: PositionRow): PositionForValuation {
  return {
    id: row.id,
    assetClass: row.assetClass as AssetClass,
    quantity: row.quantity,
    averagePriceCents: row.averagePriceCents,
    symbol: row.symbol,
    micCode: row.micCode,
    manualValueCents: row.manualValueCents,
    manualValueDate: row.manualValueDate,
    marketValueCents: row.marketValueCents,
    marketValueOn: row.marketValueOn,
    country: row.country,
  };
}
