import { Module } from "@nestjs/common";
import { AccountsHttpModule } from "@/modules/accounts/accounts-http.module";
import { AnomaliesModule } from "@/modules/anomalies/anomalies.module";
import { BudgetsModule } from "@/modules/budgets/budgets.module";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { InsightsModule } from "@/modules/insights/insights.module";
import { TransactionsHttpModule } from "@/modules/transactions/transactions-http.module";
import { CategoryScreenService } from "./category-screen.service";
import { SpendingScreenController } from "./spending-screen.controller";
import { SpendingScreenService } from "./spending-screen.service";

@Module({
  imports: [
    InsightsModule,
    BudgetsModule,
    TransactionsHttpModule,
    AnomaliesModule,
    AccountsHttpModule,
    CategoriesModule,
  ],
  controllers: [SpendingScreenController],
  providers: [SpendingScreenService, CategoryScreenService],
})
export class SpendingScreenModule {}
