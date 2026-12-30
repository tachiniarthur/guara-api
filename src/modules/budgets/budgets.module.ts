import { Module } from "@nestjs/common";
import { AiModule } from "@/modules/ai";
import { AccountsModule } from "@/modules/accounts/accounts.module";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { BudgetSpending } from "./budget-spending";
import { BudgetsController } from "./budgets.controller";
import { BudgetsRepository } from "./budgets.repository";
import { BudgetsService } from "./budgets.service";
import { BudgetsAiTools } from "./budgets.ai-tools";

/** Tetos de gasto (E08) pela API. Exporta o `BudgetsService`. */
@Module({
  imports: [AiModule, TransactionsModule, CategoriesModule, AccountsModule],
  controllers: [BudgetsController],
  providers: [BudgetsAiTools, BudgetsService, BudgetsRepository, BudgetSpending],
  exports: [BudgetsService],
})
export class BudgetsModule {}
