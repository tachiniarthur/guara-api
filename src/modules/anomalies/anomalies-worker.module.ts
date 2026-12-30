import { Module } from "@nestjs/common";
import { CategoriesWorkerModule } from "@/modules/categories/categories-worker.module";
import { NotifierModule } from "@/modules/notifications/notifier.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { AnomaliesDetector } from "./anomalies-detector";
import { AnomaliesRepository } from "./anomalies.repository";

/** Detecção de compras fora do padrão no worker (chamada pelo `SpendingProcessor`). */
@Module({
  imports: [TransactionsModule, CategoriesWorkerModule, NotifierModule],
  providers: [AnomaliesDetector, AnomaliesRepository],
  exports: [AnomaliesDetector],
})
export class AnomaliesWorkerModule {}
