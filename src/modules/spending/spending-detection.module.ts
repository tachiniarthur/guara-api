import { Module } from "@nestjs/common";
import { AnomaliesWorkerModule } from "@/modules/anomalies/anomalies-worker.module";
import { BudgetsWorkerModule } from "@/modules/budgets/budgets-worker.module";
import { CategoriesWorkerModule } from "@/modules/categories/categories-worker.module";
import { SubscriptionsWorkerModule } from "@/modules/subscriptions/subscriptions-worker.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { SpendingDetectionService } from "./spending-detection.service";

/** Os detectores de gastos juntos, sem nenhum processor: o worker, os seeders e os testes usam. */
@Module({
  imports: [
    TransactionsModule,
    SubscriptionsWorkerModule,
    BudgetsWorkerModule,
    AnomaliesWorkerModule,
    CategoriesWorkerModule,
  ],
  providers: [SpendingDetectionService],
  exports: [SpendingDetectionService],
})
export class SpendingDetectionModule {}
