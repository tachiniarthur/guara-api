import { Module } from "@nestjs/common";
import { AnomaliesModule } from "@/modules/anomalies/anomalies.module";
import { BudgetsModule } from "@/modules/budgets/budgets.module";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { DashboardModule } from "@/modules/dashboard/dashboard.module";
import { GoalsModule } from "@/modules/goals/goals.module";
import { InsightsModule } from "@/modules/insights/insights.module";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { SubscriptionsModule } from "@/modules/subscriptions/subscriptions.module";
import { TransactionsHttpModule } from "@/modules/transactions/transactions-http.module";
import { UsersModule } from "@/modules/users/users.module";
import { HomeScreenController } from "./home-screen.controller";
import { HomeScreenService } from "./home-screen.service";

@Module({
  imports: [
    DashboardModule,
    InsightsModule,
    BudgetsModule,
    TransactionsHttpModule,
    AnomaliesModule,
    SubscriptionsModule,
    InvestmentsModule,
    GoalsModule,
    CategoriesModule,
    UsersModule,
  ],
  controllers: [HomeScreenController],
  providers: [HomeScreenService],
})
export class HomeScreenModule {}
