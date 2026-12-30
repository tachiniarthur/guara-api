import { Module } from "@nestjs/common";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { TransactionsReadService } from "./transactions-read.service";
import { TransactionsController } from "./transactions.controller";
import { TransactionsModule } from "./transactions.module";

/**
 * Rotas de lançamentos (E04). Separado do `TransactionsModule` (contrato C1), que o worker
 * também importa.
 */
@Module({
  imports: [TransactionsModule, CategoriesModule],
  controllers: [TransactionsController],
  providers: [TransactionsReadService],
  exports: [TransactionsReadService],
})
export class TransactionsHttpModule {}
