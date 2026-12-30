import { Injectable } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import type { FetchPricesJobData } from "@/infra/queue";
import { ForeignListingsRegistry } from "./foreign-listings.registry";
import { ForeignSearchMemory } from "./foreign-search.memory";
import { FxRatesService } from "./fx-rates.service";
import { PricesRepository } from "./prices.repository";
import { TwelveDataPriceProvider } from "./twelve-data.provider";

export interface FetchPricesResult {
  quotes: number;
  quoted: number;
  fx: number;
  found: number;
}

/**
 * Job `fetch-prices` (worker): busca o que a API pediu e grava nas tabelas globais. A licença já
 * foi conferida na API (que só pede para usuário liberado). Cada busca passa pelo orçamento de
 * créditos; sem crédito, o job termina sem buscar (a API serve o que tiver).
 */
@Injectable()
export class FetchPricesJob {
  constructor(
    private readonly twelveData: TwelveDataPriceProvider,
    private readonly fx: FxRatesService,
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: PricesRepository,
    private readonly registry: ForeignListingsRegistry,
    private readonly searches: ForeignSearchMemory,
  ) {}

  async run(data: FetchPricesJobData, now = new Date()): Promise<FetchPricesResult> {
    const result: FetchPricesResult = { quotes: 0, quoted: 0, fx: 0, found: 0 };
    if (data.quotes && data.quotes.length > 0) {
      const quotes = await this.twelveData.getQuotes(data.quotes, now);
      result.quotes = data.quotes.length;
      result.quoted = [...quotes.values()].filter(Boolean).length;
      await this.registry.notify(quotes);
    }
    if (data.fxCurrent && (await this.fx.current("USD-BRL", now))) result.fx += 1;
    for (const day of data.fxDays ?? []) {
      if (await this.fx.on("USD-BRL", day, now)) result.fx += 1;
    }
    for (const symbol of data.searchSymbols ?? []) {
      const found = await this.twelveData.search(symbol, now);
      // `null` é "a fonte não respondeu": só a resposta (mesmo vazia) fica anotada.
      if (!found) continue;
      await this.repository.upsertForeignAssets(
        this.serviceDb.db,
        found.map((asset) => ({
          symbol: asset.symbol,
          micCode: asset.micCode,
          name: asset.name,
          instrumentType: asset.instrumentType,
          currency: asset.currency,
          exchange: asset.exchange,
          lastSyncedAt: now,
        })),
      );
      // Só depois de gravar: se a gravação falhar, o próximo pedido busca de novo.
      await this.searches.remember(symbol);
      result.found += found.length;
    }
    return result;
  }
}
