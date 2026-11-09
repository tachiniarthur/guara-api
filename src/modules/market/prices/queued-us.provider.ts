import { Injectable } from "@nestjs/common";
import { isUsMicCode } from "@/integrations";
import { PricesReader, UsPriceProvider } from "./access";
import { PriceFetchRequester } from "./price-fetch.requester";
import type { PriceQuote, PriceTarget } from "./price-provider";
import { priceKey } from "./price-provider";
import { type PriceCacheRow, PricesRepository } from "./prices.repository";
import { fromCache } from "./twelve-data.provider";
import { isUsQuoteFresh } from "./us-quote-freshness";

/**
 * Cotações dos EUA no processo HTTP: lê `asset_price_cache`; o que faltar ou tiver vencido vai
 * num pedido só ao worker (que reserva os créditos e busca na Twelve Data), e lê de novo. Sem
 * resposta a tempo, serve o último preço salvo ou `null`.
 */
@Injectable()
export class QueuedUsPriceProvider extends UsPriceProvider {
  constructor(
    private readonly reader: PricesReader,
    private readonly repository: PricesRepository,
    private readonly requester: PriceFetchRequester,
  ) {
    super();
  }

  async getQuotes(targets: PriceTarget[], now: Date): Promise<Map<string, PriceQuote | null>> {
    const result = new Map<string, PriceQuote | null>();
    const wanted = new Map<string, { symbol: string; micCode: string }>();
    for (const target of targets) {
      const key = priceKey(target.symbol, target.micCode);
      if (target.micCode && isUsMicCode(target.micCode)) {
        wanted.set(key, { symbol: target.symbol, micCode: target.micCode });
      } else {
        result.set(key, null);
      }
    }
    if (wanted.size === 0) return result;

    const load = async () =>
      new Map(
        (
          await this.reader.read((db) => this.repository.findCachedPrices(db, [...wanted.values()]))
        ).map((row): [string, PriceCacheRow] => [priceKey(row.symbol, row.micCode), row]),
      );
    let cached = await load();
    const stale = [...wanted].filter(([key]) => {
      const row = cached.get(key);
      return !row || !isUsQuoteFresh(row.fetchedAt, now);
    });
    if (stale.length > 0) {
      await this.requester.request({ quotes: stale.map(([, target]) => target) }, now);
      cached = await load();
    }
    for (const key of wanted.keys()) {
      const row = cached.get(key);
      result.set(key, row ? fromCache(row) : null);
    }
    return result;
  }
}
