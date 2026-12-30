import { Module } from "@nestjs/common";
import { AccountScreenModule } from "./account/account-screen.module";
import { AlertsScreenModule } from "./alerts/alerts-screen.module";
import { BudgetsScreenModule } from "./budgets/budgets-screen.module";
import { GoalsScreenModule } from "./goals/goals-screen.module";
import { HomeScreenModule } from "./home/home-screen.module";
import { InvestmentsScreenModule } from "./investments/investments-screen.module";
import { InvestorProfileScreenModule } from "./investor-profile/investor-profile-screen.module";
import { NotificationsScreenModule } from "./notifications/notifications-screen.module";
import { PlannedExpensesScreenModule } from "./planned-expenses/planned-expenses-screen.module";
import { PlansScreenModule } from "./plans/plans-screen.module";
import { ReportScreenModule } from "./report/report-screen.module";
import { SimulatorScreenModule } from "./simulator/simulator-screen.module";
import { SpendingScreenModule } from "./spending/spending-screen.module";
import { SubscriptionsScreenModule } from "./subscriptions/subscriptions-screen.module";
import { TransactionsScreenModule } from "./transactions/transactions-screen.module";

/**
 * Rotas por tela (`/v1/screens/...`): cada uma entrega numa chamada os campos que a tela mostra,
 * já calculados e formatados. Só compõem os services exportados dos módulos de domínio; nenhum
 * módulo de domínio depende delas.
 */
@Module({
  imports: [
    HomeScreenModule,
    AccountScreenModule,
    PlansScreenModule,
    InvestorProfileScreenModule,
    NotificationsScreenModule,
    ReportScreenModule,
    SpendingScreenModule,
    TransactionsScreenModule,
    PlannedExpensesScreenModule,
    BudgetsScreenModule,
    AlertsScreenModule,
    GoalsScreenModule,
    InvestmentsScreenModule,
    SubscriptionsScreenModule,
    SimulatorScreenModule,
  ],
})
export class ScreensModule {}
