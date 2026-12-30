import { Module } from "@nestjs/common";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { AccountsReadService } from "./accounts-read.service";
import { AccountsModule } from "./accounts.module";
import { AccountsController } from "./accounts.controller";

/**
 * Rotas de contas e cartões (E03). Separado do `AccountsModule` (contrato C1), que o worker
 * também importa.
 */
@Module({
  imports: [AccountsModule, TransactionsModule],
  controllers: [AccountsController],
  providers: [AccountsReadService],
  exports: [AccountsReadService],
})
export class AccountsHttpModule {}
