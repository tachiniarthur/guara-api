import { Module } from "@nestjs/common";
import { AiModule } from "@/modules/ai";
import { MarketCache } from "./market-cache";
import { MarketDataService } from "./market-data.service";
import { MarketController } from "./market.controller";
import { MarketRepository } from "./market.repository";
import { MarketService } from "./market.service";
import {
  API_PRICES_PROVIDERS,
  ForeignAssetsService,
  PricesService,
  UsQuotesLicense,
} from "./prices";
import { QuotesService } from "./quotes.service";
import { MarketAiTools } from "./market.ai-tools";

/** Mercado no processo HTTP: catálogo, cotações, histórico e página do ativo. */
@Module({
  imports: [AiModule],
  controllers: [MarketController],
  providers: [
    MarketAiTools,
    MarketService,
    MarketRepository,
    MarketCache,
    QuotesService,
    ...API_PRICES_PROVIDERS,
    MarketDataService,
  ],
  exports: [MarketService, PricesService, ForeignAssetsService, UsQuotesLicense],
})
export class MarketModule {}
