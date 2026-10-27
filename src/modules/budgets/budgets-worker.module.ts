import { Module } from "@nestjs/common";
import { CategoriesWorkerModule } from "@/modules/categories/categories-worker.module";
import { NotificationsWorkerModule } from "@/modules/notifications/notifications-worker.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { BudgetSpending } from "./budget-spending";
import { BudgetsDetector } from "./budgets-detector";
import { BudgetsRepository } from "./budgets.repository";

/** Avisos de teto no worker (chamados pelo `SpendingProcessor`). */
@Module({
  imports: [TransactionsModule, CategoriesWorkerModule, NotificationsWorkerModule],
  providers: [BudgetsDetector, BudgetsRepository, BudgetSpending],
  exports: [BudgetsDetector],
})
export class BudgetsWorkerModule {}
