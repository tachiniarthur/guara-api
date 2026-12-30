import { Module } from "@nestjs/common";
import { PlansModule } from "@/common/plans";
import { DatabaseModule } from "@/infra/database";
import { AiModule } from "@/modules/ai";
import { AccountsModule } from "@/modules/accounts/accounts.module";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { InsightsModule } from "@/modules/insights/insights.module";
import { InvestmentsModule } from "@/modules/investments/investments.module";
import { NotificationsWorkerModule } from "@/modules/notifications/notifications-worker.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { UsersWorkerModule } from "@/modules/users/users-worker.module";
import { FullExportBuilder } from "./full-export";
import { ReportGenerator } from "./report-generator";
import { ReportsPurger } from "./reports-purger";
import { ReportsProcessor } from "./reports.processor";
import { ReportsRepository } from "./reports.repository";
import { ReportsScheduler } from "./reports.scheduler";

/**
 * Relatórios no worker: o processor da fila `reports` e a limpeza diária. Os relatórios usam os
 * mesmos services da API (gastos, carteira), que leem como o usuário pelo `Database` (com RLS):
 * por isso este módulo abre o `DatabaseModule` no worker, e o `AiModule`, porque os módulos da
 * API registram as tools do Lobo Guará ao subir.
 */
@Module({
  imports: [
    DatabaseModule,
    // As tools de gastos (do InsightsModule) consultam o plano.
    PlansModule,
    AiModule,
    TransactionsModule,
    AccountsModule,
    CategoriesModule,
    InsightsModule,
    InvestmentsModule,
    NotificationsWorkerModule,
    UsersWorkerModule,
  ],
  providers: [
    ReportsRepository,
    FullExportBuilder,
    ReportGenerator,
    ReportsPurger,
    ReportsProcessor,
    ReportsScheduler,
  ],
  exports: [ReportGenerator, ReportsPurger],
})
export class ReportsWorkerModule {}
