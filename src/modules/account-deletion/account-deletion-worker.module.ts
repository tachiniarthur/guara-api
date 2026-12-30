import { Module } from "@nestjs/common";
import { AccountsProcessor } from "./accounts.processor";
import { AccountsRepository } from "./accounts.repository";
import { AccountsScheduler } from "./accounts.scheduler";
import { UnconfirmedCleanupService } from "./unconfirmed-cleanup.service";

/** Contas no worker: a limpeza diária dos cadastros que nunca confirmaram o e-mail. */
@Module({
  providers: [UnconfirmedCleanupService, AccountsRepository, AccountsProcessor, AccountsScheduler],
  exports: [UnconfirmedCleanupService],
})
export class AccountDeletionWorkerModule {}
