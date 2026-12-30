import { Module } from "@nestjs/common";
import { GoalsModule } from "@/modules/goals/goals.module";
import { InsightsModule } from "@/modules/insights/insights.module";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { GoalsScreenController } from "./goals-screen.controller";
import { GoalsScreenService } from "./goals-screen.service";

@Module({
  imports: [GoalsModule, InvestmentsModule, InsightsModule],
  controllers: [GoalsScreenController],
  providers: [GoalsScreenService],
})
export class GoalsScreenModule {}
