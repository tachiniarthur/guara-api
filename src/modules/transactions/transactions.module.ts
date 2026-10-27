import { Module } from "@nestjs/common";
import { TransactionsSyncedProducer } from "./transactions-synced.producer";
import { TransactionsService } from "./transactions.service";

/**
 * Lançamentos (contrato C1): leitura, troca de categoria e o job `transactions-synced`. Sem rotas
 * ainda (E04). Os services recebem o executor, então o mesmo módulo serve à API e ao worker.
 */
@Module({
  providers: [TransactionsService, TransactionsSyncedProducer],
  exports: [TransactionsService, TransactionsSyncedProducer],
})
export class TransactionsModule {}
