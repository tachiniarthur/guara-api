import { Module } from "@nestjs/common";
import { AiModule } from "@/modules/ai";
import { MarketModule } from "@/modules/market/market.module";
import { PriceAlertsController } from "./price-alerts.controller";
import { PriceAlertsRepository } from "./price-alerts.repository";
import { PriceAlertsService } from "./price-alerts.service";
import { PriceAlertsAiTools } from "./price-alerts.ai-tools";

/** Alertas de preço no processo HTTP. O disparo fica no `PriceAlertsWorkerModule`. */
@Module({
  imports: [AiModule, MarketModule],
  controllers: [PriceAlertsController],
  providers: [PriceAlertsAiTools, PriceAlertsService, PriceAlertsRepository],
  exports: [PriceAlertsService],
})
export class PriceAlertsModule {}
