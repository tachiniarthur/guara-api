import { Module } from "@nestjs/common";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { MarketModule } from "@/modules/market/market.module";
import { SimulationsController } from "./simulations.controller";
import { SimulationsRepository } from "./simulations.repository";
import { SimulationsService } from "./simulations.service";

/** Simulador (aposentadoria, objetivo, cortar um gasto) e simulações salvas. */
@Module({
  imports: [MarketModule, InvestmentsModule],
  controllers: [SimulationsController],
  providers: [SimulationsService, SimulationsRepository],
  exports: [SimulationsService],
})
export class SimulationsModule {}
