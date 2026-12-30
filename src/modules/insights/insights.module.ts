import { Module } from "@nestjs/common";
import { AiModule } from "@/modules/ai";
import { AccountsModule } from "@/modules/accounts/accounts.module";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { InsightsController } from "./insights.controller";
import { InsightsService } from "./insights.service";
import { InsightsAiTools } from "./insights.ai-tools";

/** Gráficos e análises de gastos (E06). Exporta o `InsightsService`. */
@Module({
  imports: [AiModule, TransactionsModule, AccountsModule, CategoriesModule],
  controllers: [InsightsController],
  providers: [InsightsAiTools, InsightsService],
  exports: [InsightsService],
})
export class InsightsModule {}
