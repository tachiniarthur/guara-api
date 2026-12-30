import { Module } from "@nestjs/common";
import { BelongingsModule } from "@/modules/belongings/belongings.module";
import { GoalsModule } from "@/modules/goals/goals.module";
import { InsightsModule } from "@/modules/insights/insights.module";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { InvestorProfileModule } from "@/modules/investor-profile/investor-profile.module";
import { SimulationsModule } from "@/modules/simulations/simulations.module";
import { SimulatorScreenController } from "./simulator-screen.controller";
import { SimulatorScreenService } from "./simulator-screen.service";

@Module({
  imports: [
    SimulationsModule,
    InvestmentsModule,
    InsightsModule,
    InvestorProfileModule,
    BelongingsModule,
    GoalsModule,
  ],
  controllers: [SimulatorScreenController],
  providers: [SimulatorScreenService],
})
export class SimulatorScreenModule {}
