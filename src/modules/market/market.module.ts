import { Module } from "@nestjs/common";
import { MarketCache } from "./market-cache";
import { MarketDataService } from "./market-data.service";
import { MarketController } from "./market.controller";
import { MarketRepository } from "./market.repository";
import { MarketService } from "./market.service";
import { QuotesService } from "./quotes.service";

/** Mercado no processo HTTP: catálogo, cotações, histórico e página do ativo. */
@Module({
  controllers: [MarketController],
  providers: [MarketService, MarketRepository, MarketCache, QuotesService, MarketDataService],
  exports: [MarketService],
})
export class MarketModule {}
