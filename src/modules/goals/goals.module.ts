import { Module } from "@nestjs/common";
import { AiModule } from "@/modules/ai";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { SimulationsModule } from "@/modules/simulations/simulations.module";
import { GoalsController } from "./goals.controller";
import { GoalsRepository } from "./goals.repository";
import { GoalsService } from "./goals.service";
import { GoalsAiTools } from "./goals.ai-tools";

/** Metas e o progresso delas. */
@Module({
  imports: [AiModule, SimulationsModule, InvestmentsModule],
  controllers: [GoalsController],
  providers: [GoalsAiTools, GoalsService, GoalsRepository],
  exports: [GoalsService],
})
export class GoalsModule {}
