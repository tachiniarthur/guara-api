import { Module } from "@nestjs/common";
import { MarketCache } from "./market-cache";
import { MarketJobsService } from "./market-jobs.service";
import { MarketProcessor } from "./market.processor";
import { MarketRepository } from "./market.repository";
import { MarketScheduler } from "./market.scheduler";
import { QuotedSymbolsRegistry } from "./quoted-symbols.registry";
import { QuotesService } from "./quotes.service";

/**
 * Mercado no worker: sincroniza o catálogo e atualiza as cotações acompanhadas. Exporta o
 * registro para carteira e alertas plugarem tickers e ouvintes, e as cotações com cache.
 */
@Module({
  providers: [
    MarketProcessor,
    MarketScheduler,
    MarketJobsService,
    MarketRepository,
    MarketCache,
    QuotesService,
    QuotedSymbolsRegistry,
  ],
  exports: [QuotedSymbolsRegistry, QuotesService],
})
export class MarketWorkerModule {}
