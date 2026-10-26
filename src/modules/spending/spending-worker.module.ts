import { Module } from "@nestjs/common";
import { AnomaliesWorkerModule } from "@/modules/anomalies/anomalies-worker.module";
import { BudgetsWorkerModule } from "@/modules/budgets/budgets-worker.module";
import { CategoriesWorkerModule } from "@/modules/categories/categories-worker.module";
import { SubscriptionsWorkerModule } from "@/modules/subscriptions/subscriptions-worker.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { SpendingProcessor } from "./spending.processor";

/** Gastos no worker: o processor da fila `spending` e os detectores de cada etapa. */
@Module({
  imports: [
    TransactionsModule,
    SubscriptionsWorkerModule,
    BudgetsWorkerModule,
    AnomaliesWorkerModule,
    CategoriesWorkerModule,
  ],
  providers: [SpendingProcessor],
})
export class SpendingWorkerModule {}
