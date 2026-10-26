import { Module } from "@nestjs/common";
import { SubscriptionsWorkerModule } from "@/modules/subscriptions/subscriptions-worker.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { SpendingProcessor } from "./spending.processor";

/** Gastos no worker: o processor da fila `spending` e os detectores de cada etapa. */
@Module({
  imports: [TransactionsModule, SubscriptionsWorkerModule],
  providers: [SpendingProcessor],
})
export class SpendingWorkerModule {}
