import { Injectable } from "@nestjs/common";
import { Database } from "@/infra/database";
import { MarketService } from "@/modules/market/market.service";
import { PricesService, type QuoteInBrl } from "@/modules/market/prices";
import type { PortfolioValuation } from "@/shared/portfolio";
import { InvestmentsRepository, type PositionRow } from "./investments.repository";
import {
  type PortfolioQuotes,
  domesticRows,
  foreignListings,
  toPortfolioQuotes,
  valueRows,
} from "./portfolio-valuation";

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
    const domestic = [...new Set(domesticRows(rows).map((row) => row.symbol))];
    const abroad = foreignListings(rows);
    const [domesticQuotes, foreignQuotes] = await Promise.all([
      domestic.length > 0
        ? this.market.getQuotes(userId, domestic, now).then(({ data }) => data)
        : [],
      abroad.length > 0
        ? this.prices.quotesInBrl(userId, abroad, now)
        : new Map<string, QuoteInBrl | null>(),
    ]);
    return toPortfolioQuotes(domesticQuotes, foreignQuotes);
  }
}
