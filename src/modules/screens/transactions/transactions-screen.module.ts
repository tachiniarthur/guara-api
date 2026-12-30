import { Module } from "@nestjs/common";
import { AccountsHttpModule } from "@/modules/accounts/accounts-http.module";
import { AnomaliesModule } from "@/modules/anomalies/anomalies.module";
import { BudgetsModule } from "@/modules/budgets/budgets.module";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { InsightsModule } from "@/modules/insights/insights.module";
import { TransactionsHttpModule } from "@/modules/transactions/transactions-http.module";
import { TransactionsScreenController } from "./transactions-screen.controller";
import { TransactionsScreenService } from "./transactions-screen.service";

@Module({
  imports: [
    TransactionsHttpModule,
    InsightsModule,
    BudgetsModule,
    AnomaliesModule,
    AccountsHttpModule,
    CategoriesModule,
  ],
  controllers: [TransactionsScreenController],
  providers: [TransactionsScreenService],
})
export class TransactionsScreenModule {}
