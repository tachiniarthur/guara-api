import { Module } from "@nestjs/common";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { SubscriptionsDetector } from "./subscriptions-detector";
import { SubscriptionsRepository } from "./subscriptions.repository";

/** Detecção de assinaturas no worker (chamada pelo `SpendingProcessor`). */
@Module({
  imports: [TransactionsModule],
  providers: [SubscriptionsDetector, SubscriptionsRepository],
  exports: [SubscriptionsDetector],
})
export class SubscriptionsWorkerModule {}
