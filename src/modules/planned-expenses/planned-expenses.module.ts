import { Module } from "@nestjs/common";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { SubscriptionsModule } from "@/modules/subscriptions/subscriptions.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { PlannedExpensesController } from "./planned-expenses.controller";
import { PlannedExpensesRepository } from "./planned-expenses.repository";
import { PlannedExpensesService } from "./planned-expenses.service";

/** Gastos futuros, sugestões de gasto recorrente e a projeção dos próximos meses. */
@Module({
  imports: [CategoriesModule, SubscriptionsModule, TransactionsModule],
  controllers: [PlannedExpensesController],
  providers: [PlannedExpensesService, PlannedExpensesRepository],
  exports: [PlannedExpensesService],
})
export class PlannedExpensesModule {}
