import { Injectable } from "@nestjs/common";
import { Database } from "@/infra/database";
import { MarketService } from "@/modules/market/market.service";
import { PricesService, type QuoteInBrl } from "@/modules/market/prices";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import {
  type AssetClass,
  type PortfolioValuation,
  type PositionForValuation,
  type QuoteForValuation,
  quoteKey,
  valuePortfolio,
} from "@/shared/portfolio";
import { InvestmentsRepository, type PositionRow } from "./investments.repository";

export interface PortfolioQuotes {
  forValuation: Map<string, QuoteForValuation | null>;
  /** Cotação em centavos de real da posição (B3 pelo ticker; EUA já convertida). */
  priceOf: (row: Pick<PositionRow, "symbol" | "micCode">) => number | null;
  /** Ativos dos EUA: cotação em US$ e câmbio, pela chave `quoteKey`. */
  foreign: Map<string, QuoteInBrl | null>;
}

export interface LoadedPortfolio {
  rows: PositionRow[];
  quotes: PortfolioQuotes;
  valuation: PortfolioValuation;
}

/** Lê a carteira de uma pessoa e avalia cada posição pelas cotações de agora. */
@Injectable()
export class PortfolioLoader {
  constructor(
    private readonly database: Database,
    private readonly repository: InvestmentsRepository,
    private readonly market: MarketService,
    private readonly prices: PricesService,
  ) {}

  async load(userId: string, now: Date): Promise<LoadedPortfolio> {
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.listPositions(tx, userId),
    );
    const quotes = await this.getQuotes(userId, rows, now);
    return { rows, quotes, valuation: valueRows(rows, quotes.forValuation) };
  }

  /**
   * Cotações das posições com ticker: B3 pelo catálogo (Brapi); EUA pelo roteador de preços,
   * já em reais pelo câmbio do momento. Chave: `quoteKey(ticker, MIC)`.
   */
  async getQuotes(
    userId: string,
    rows: Array<Pick<PositionRow, "symbol" | "micCode">>,
    now: Date,
  ): Promise<PortfolioQuotes> {
    const prices = new Map<string, number | null>();
    const forValuation = new Map<string, QuoteForValuation | null>();
    const foreign = new Map<string, QuoteInBrl | null>();
    const domestic = [
      ...new Set(rows.flatMap((row) => (row.symbol && !row.micCode ? [row.symbol] : []))),
    ];
    const abroad = rows.flatMap((row) =>
      row.symbol && row.micCode ? [{ symbol: row.symbol, micCode: row.micCode }] : [],
    );
    if (domestic.length > 0) {
      const { data } = await this.market.getQuotes(userId, domestic, now);
      for (const quote of data) {
        prices.set(quote.symbol, quote.priceCents);
        forValuation.set(quote.symbol, {
          priceCents: quote.priceCents,
          quotedOn: quote.quotedAt ? dayKeyInSaoPaulo(quote.quotedAt) : null,
        });
      }
    }
    if (abroad.length > 0) {
      for (const [key, found] of await this.prices.quotesInBrl(userId, abroad, now)) {
        foreign.set(key, found);
        const priceCents = found?.priceBrlCents ?? null;
        prices.set(key, priceCents);
        forValuation.set(key, {
          priceCents,
          quotedOn: found?.quote.asOf ? dayKeyInSaoPaulo(found.quote.asOf) : null,
        });
      }
    }
    return {
      forValuation,
      foreign,
      priceOf: (row) =>
        row.symbol ? (prices.get(quoteKey(row.symbol, row.micCode)) ?? null) : null,
    };
  }
}

export function valueRows(
  rows: PositionRow[],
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
