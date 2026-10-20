import { Injectable } from "@nestjs/common";
import { NotImplementedError } from "../not-implemented.error";

/** Brapi: cotações da B3 (ações, FIIs, ETFs, BDRs) e indicadores. */

export interface BrapiQuote {
  symbol: string;
  /** Preço em centavos. `null` se a Brapi não devolver (nunca inventar 0). */
  priceCents: number | null;
  currency: string;
  /** Variação do dia em porcentagem (ex.: "1.25"), como string decimal para não perder precisão. */
  changePercent: string | null;
  quotedAt: Date | null;
}

export interface BrapiTickerSearchResult {
  symbol: string;
  name: string;
  type: "stock" | "fund" | "bdr" | "etf" | "other";
}

export interface BrapiHistoryPoint {
  date: Date;
  closeCents: number | null;
}

export abstract class BrapiClient {
  abstract getQuotes(symbols: string[]): Promise<BrapiQuote[]>;
  abstract searchTickers(query: string): Promise<BrapiTickerSearchResult[]>;
  abstract getHistory(
    symbol: string,
    range: "1mo" | "3mo" | "1y" | "5y",
  ): Promise<BrapiHistoryPoint[]>;
}

@Injectable()
export class NotImplementedBrapiClient implements BrapiClient {
  getQuotes(): Promise<BrapiQuote[]> {
    throw new NotImplementedError("brapi", "getQuotes");
  }
  searchTickers(): Promise<BrapiTickerSearchResult[]> {
    throw new NotImplementedError("brapi", "searchTickers");
  }
  getHistory(): Promise<BrapiHistoryPoint[]> {
    throw new NotImplementedError("brapi", "getHistory");
  }
}
