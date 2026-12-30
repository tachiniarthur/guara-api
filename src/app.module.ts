import { LayoutsModule } from "@/modules/layouts/layouts.module";
import { Module } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { ZodSerializerInterceptor, ZodValidationPipe } from "nestjs-zod";
import { AuthModule } from "@/common/auth";
import { GlobalExceptionFilter } from "@/common/errors";
import { IdempotencyInterceptor, RateLimitModule, UserRateLimitInterceptor } from "@/common/http";
import { PlansModule } from "@/common/plans";
import { ConfigModule } from "@/config";
import { CacheModule } from "@/infra/cache";
import { CryptoModule } from "@/infra/crypto";
import { DatabaseModule } from "@/infra/database";
import { LoggerModule } from "@/infra/logger";
import { QueueModule } from "@/infra/queue";
import { IntegrationsModule } from "@/integrations";
import { AccountDeletionModule } from "@/modules/account-deletion/account-deletion.module";
import { AccountsHttpModule } from "@/modules/accounts/accounts-http.module";
import { AiModule } from "@/modules/ai";
import { BelongingsModule } from "@/modules/belongings/belongings.module";
import { AnomaliesModule } from "@/modules/anomalies/anomalies.module";
import { BudgetsModule } from "@/modules/budgets/budgets.module";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { ChatModule } from "@/modules/chat/chat.module";
import { DashboardModule } from "@/modules/dashboard/dashboard.module";
import { GoalsModule } from "@/modules/goals/goals.module";
import { HealthModule } from "@/modules/health/health.module";
import { InsightsModule } from "@/modules/insights/insights.module";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { InvestorProfileModule } from "@/modules/investor-profile/investor-profile.module";
import { MarketModule } from "@/modules/market/market.module";
import { NotificationsModule } from "@/modules/notifications/notifications.module";
import { OnboardingModule } from "@/modules/onboarding/onboarding.module";
import { PlannedExpensesModule } from "@/modules/planned-expenses/planned-expenses.module";
import { PlansHttpModule } from "@/modules/plans/plans.module";
import { PriceAlertsModule } from "@/modules/price-alerts/price-alerts.module";
import { ReportsModule } from "@/modules/reports/reports.module";
import { ScreensModule } from "@/modules/screens/screens.module";
import { SimulationsModule } from "@/modules/simulations/simulations.module";
import { SubscriptionsModule } from "@/modules/subscriptions/subscriptions.module";
import { TransactionsHttpModule } from "@/modules/transactions/transactions-http.module";
import { UsersModule } from "@/modules/users/users.module";

/** Módulo raiz do processo HTTP. */
@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    DatabaseModule,
    CacheModule,
    RateLimitModule,
    QueueModule,
    CryptoModule,
    IntegrationsModule,
    AuthModule,
    PlansModule,
    AiModule,
    HealthModule,
    UsersModule,
    PlansHttpModule,
    NotificationsModule,
    OnboardingModule,
    InvestorProfileModule,
    MarketModule,
    BelongingsModule,
    InvestmentsModule,
    PriceAlertsModule,
    SimulationsModule,
    GoalsModule,
    ChatModule,
    CategoriesModule,
    InsightsModule,
    SubscriptionsModule,
    PlannedExpensesModule,
    BudgetsModule,
    AnomaliesModule,
    DashboardModule,
    ScreensModule,
    ReportsModule,
    AccountsHttpModule,
    TransactionsHttpModule,
    AccountDeletionModule,
    LayoutsModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    // Ordem importa: o limite por usuário vem primeiro (pedido barrado não reserva a chave de
    // idempotência); o de idempotência fica por fora e guarda a resposta já serializada.
    { provide: APP_INTERCEPTOR, useClass: UserRateLimitInterceptor },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
  ],
})
export class AppModule {}
