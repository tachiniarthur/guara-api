import { Module } from "@nestjs/common";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { MarketModule } from "@/modules/market/market.module";
import { SimulationsController } from "./simulations.controller";
import { SimulationsRepository } from "./simulations.repository";
import { SimulationsService } from "./simulations.service";
import { SimulationsAiTools } from "./simulations.ai-tools";

/** Simulador (aposentadoria, objetivo, cortar um gasto) e simulações salvas. */
@Module({
  imports: [MarketModule, InvestmentsModule],
  controllers: [SimulationsController],
  providers: [SimulationsAiTools, SimulationsService, SimulationsRepository],
  exports: [SimulationsService],
})
export class SimulationsModule {}
