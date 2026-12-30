import { Module } from "@nestjs/common";
import { TransactionsSyncedProducer } from "./transactions-synced.producer";
import { TransactionsRepository } from "./transactions.repository";
import { TransactionsService } from "./transactions.service";

/**
 * Lançamentos (contrato C1): leitura, troca de categoria e o job `transactions-synced`. As
 * rotas ficam no `TransactionsHttpModule`. Os services recebem o executor, então o mesmo módulo
 * serve à API e ao worker.
 */
@Module({
  providers: [TransactionsRepository, TransactionsService, TransactionsSyncedProducer],
  exports: [TransactionsService, TransactionsSyncedProducer],
})
export class TransactionsModule {}
