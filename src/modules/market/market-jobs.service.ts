import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { BrapiClient } from "@/integrations";
import type { AssetType } from "@/shared/schemas";
import { isQuoteWindow } from "./market-ttl";
import { MarketRepository } from "./market.repository";
import { QuotedSymbolsRegistry } from "./quoted-symbols.registry";
import { QuotesService } from "./quotes.service";

/**
 * Se a lista nova vier com menos da metade dos ativos de hoje, é mais provável uma resposta
 * incompleta da fonte do que metade da bolsa ter saído: atualiza, mas não desativa ninguém.
 */
const MIN_CATALOG_RATIO = 0.5;

export interface CatalogSyncResult {
  upserted: number;
  deactivated: number;
  deactivationSkipped: boolean;
}

export interface QuotesRefreshResult {
  tracked: number;
  refreshed: number;
}

/** Trabalho dos jobs da fila `market`, no worker (conexão de serviço, sem RLS). */
@Injectable()
export class MarketJobsService {
  private readonly logger = new Logger(MarketJobsService.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: MarketRepository,
    private readonly brapi: BrapiClient,
    private readonly quotes: QuotesService,
    private readonly registry: QuotedSymbolsRegistry,
  ) {}

  async syncCatalog(now = new Date()): Promise<CatalogSyncResult> {
    const entries = await this.brapi.listCatalog();
    if (entries.length === 0) throw new Error("a lista de tickers da Brapi veio vazia");

    return this.serviceDb.db.transaction(async (tx) => {
      const activeBefore = await this.repository.countActive(tx);
      await this.repository.upsertCatalog(tx, entries, now);
      if (entries.length < activeBefore * MIN_CATALOG_RATIO) {
        this.logger.warn(
          { received: entries.length, activeBefore },
          "lista de tickers muito menor que o catálogo; nenhum ativo desativado",
        );
        return { upserted: entries.length, deactivated: 0, deactivationSkipped: true };
      }
      const deactivated = await this.repository.deactivateMissing(tx, now);
      return { upserted: entries.length, deactivated, deactivationSkipped: false };
    });
  }

  async isCatalogEmpty(): Promise<boolean> {
    const count = await this.serviceDb.db.transaction((tx) => this.repository.countActive(tx));
    return count === 0;
  }

  /**
   * Atualiza as cotações dos tickers acompanhados e avisa os ouvintes. Ações só durante o
   * pregão (e um ciclo depois do fechamento); cripto, sempre.
   */
  async refreshTrackedQuotes(now = new Date()): Promise<QuotesRefreshResult> {
    const symbols = await this.registry.collect();
    if (symbols.length === 0) return { tracked: 0, refreshed: 0 };

    const assets = await this.serviceDb.db.transaction((tx) =>
      this.repository.findBySymbols(tx, symbols),
    );
    const inWindow = isQuoteWindow(now, this.quotes.refreshSeconds);
    const targets = assets
      .filter((asset) => asset.isActive && (inWindow || asset.assetType === "crypto"))
      .map((asset) => ({ symbol: asset.symbol, assetType: asset.assetType as AssetType }));
    if (targets.length === 0) return { tracked: symbols.length, refreshed: 0 };

    const quotes = await this.quotes.refresh(targets, now);
    await this.registry.notify(quotes);
    return { tracked: symbols.length, refreshed: targets.length };
  }
}
