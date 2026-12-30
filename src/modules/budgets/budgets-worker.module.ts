import { Module } from "@nestjs/common";
import { CategoriesWorkerModule } from "@/modules/categories/categories-worker.module";
import { NotifierModule } from "@/modules/notifications/notifier.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { BudgetSpending } from "./budget-spending";
import { BudgetsDetector } from "./budgets-detector";
import { BudgetsRepository } from "./budgets.repository";

/** Avisos de teto no worker (chamados pelo `SpendingProcessor`). */
@Module({
  imports: [TransactionsModule, CategoriesWorkerModule, NotifierModule],
  providers: [BudgetsDetector, BudgetsRepository, BudgetSpending],
  exports: [BudgetsDetector],
})
export class BudgetsWorkerModule {}
