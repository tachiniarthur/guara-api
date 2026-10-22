import { Module } from "@nestjs/common";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { SimulationsModule } from "@/modules/simulations/simulations.module";
import { GoalsController } from "./goals.controller";
import { GoalsRepository } from "./goals.repository";
import { GoalsService } from "./goals.service";

/** Metas e o progresso delas. */
@Module({
  imports: [SimulationsModule, InvestmentsModule],
  controllers: [GoalsController],
  providers: [GoalsService, GoalsRepository],
  exports: [GoalsService],
})
export class GoalsModule {}
