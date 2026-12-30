import { Module } from "@nestjs/common";
import { AccountsModule } from "@/modules/accounts/accounts.module";
import { BudgetsModule } from "@/modules/budgets/budgets.module";
import { ConnectionsModule } from "@/modules/connections/connections.module";
import { GoalsModule } from "@/modules/goals/goals.module";
import { InsightsModule } from "@/modules/insights/insights.module";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { NotificationsModule } from "@/modules/notifications/notifications.module";
import { PriceAlertsModule } from "@/modules/price-alerts/price-alerts.module";
import { SubscriptionsModule } from "@/modules/subscriptions/subscriptions.module";
import { DashboardController } from "./dashboard.controller";
import { DashboardService } from "./dashboard.service";

/** Painel (tela inicial). Só lê os services exportados dos outros módulos. */
@Module({
  imports: [
    InvestmentsModule,
    GoalsModule,
    PriceAlertsModule,
    NotificationsModule,
    AccountsModule,
    ConnectionsModule,
    InsightsModule,
    BudgetsModule,
    SubscriptionsModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
