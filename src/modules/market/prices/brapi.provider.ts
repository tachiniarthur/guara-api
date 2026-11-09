import { Injectable } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { centsToReais } from "@/shared/finance";
import type { AssetType } from "@/shared/schemas";
import { MarketRepository } from "../market.repository";
import { type QuoteSnapshot, QuotesService } from "../quotes.service";
import type { PriceProvider, PriceQuote, PriceTarget } from "./price-provider";
import { priceKey } from "./price-provider";

/**
 * Adaptador da Brapi para o `PriceProvider`: reaproveita o `QuotesService` (cache no Redis, TTL
 * do pregão da B3) sem mudar nada nele. Ticker fora do catálogo não chega à Brapi.
 */
@Injectable()
export class BrapiPriceProvider implements PriceProvider {
  readonly source = "brapi" as const;

  constructor(
    private readonly quotes: QuotesService,
    private readonly serviceDb: ServiceDatabase,
    private readonly catalog: MarketRepository,
  ) {}

  async getQuotes(targets: PriceTarget[], now: Date): Promise<Map<string, PriceQuote | null>> {
    const result = new Map<string, PriceQuote | null>();
    const symbols = [...new Set(targets.map((target) => target.symbol))];
    if (symbols.length === 0) return result;
    const known = new Map(
      (await this.catalog.findBySymbols(this.serviceDb.db, symbols))
        .filter((row) => row.isActive)
        .map((row) => [row.symbol, row.assetType as AssetType]),
    );
    const listed = symbols.flatMap((symbol) => {
      const assetType = known.get(symbol);
      return assetType ? [{ symbol, assetType }] : [];
    });
    const snapshots =
      listed.length > 0
        ? await this.quotes.getQuotes(listed, now)
        : new Map<string, QuoteSnapshot | null>();
    for (const target of targets) {
      const snapshot = snapshots.get(target.symbol);
      result.set(
        priceKey(target.symbol, target.micCode),
        snapshot?.priceCents == null
          ? null
          : {
              symbol: target.symbol,
              micCode: target.micCode,
              price: centsToReais(snapshot.priceCents).toFixed(2),
              previousClose:
                snapshot.previousCloseCents == null
                  ? null
                  : centsToReais(snapshot.previousCloseCents).toFixed(2),
              changePercent: snapshot.changePercent,
              currency: "BRL",
              asOf: snapshot.quotedAt ? new Date(snapshot.quotedAt) : null,
              fetchedAt: new Date(snapshot.fetchedAt),
              source: "brapi",
              delayed: true,
            },
      );
    }
    return result;
  }
}
