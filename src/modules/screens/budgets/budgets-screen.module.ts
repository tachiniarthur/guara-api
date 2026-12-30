import { Module } from "@nestjs/common";
import { AccountsHttpModule } from "@/modules/accounts/accounts-http.module";
import { BudgetsModule } from "@/modules/budgets/budgets.module";
import { InsightsModule } from "@/modules/insights/insights.module";
import { BudgetsScreenController } from "./budgets-screen.controller";
import { BudgetsScreenService } from "./budgets-screen.service";

@Module({
  imports: [BudgetsModule, InsightsModule, AccountsHttpModule],
  controllers: [BudgetsScreenController],
  providers: [BudgetsScreenService],
})
export class BudgetsScreenModule {}
