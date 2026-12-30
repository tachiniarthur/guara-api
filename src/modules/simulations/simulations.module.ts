import { Module } from "@nestjs/common";
import { AiModule } from "@/modules/ai";
import { InsightsModule } from "@/modules/insights/insights.module";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { MarketModule } from "@/modules/market/market.module";
import { SubscriptionsModule } from "@/modules/subscriptions/subscriptions.module";
import { SimulationInputsService } from "./simulation-inputs.service";
import { SimulationsController } from "./simulations.controller";
import { SimulationsRepository } from "./simulations.repository";
import { SimulationsService } from "./simulations.service";
import { SimulationsAiTools } from "./simulations.ai-tools";

/** Simulador (aposentadoria, objetivo, cortar um gasto) e simulações salvas. */
@Module({
  imports: [AiModule, MarketModule, InvestmentsModule, InsightsModule, SubscriptionsModule],
  controllers: [SimulationsController],
  providers: [
    SimulationsAiTools,
    SimulationsService,
    SimulationInputsService,
    SimulationsRepository,
  ],
  exports: [SimulationsService, SimulationInputsService],
})
export class SimulationsModule {}
