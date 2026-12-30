import { Module } from "@nestjs/common";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { SubscriptionsController } from "./subscriptions.controller";
import { SubscriptionsRepository } from "./subscriptions.repository";
import { SubscriptionsService } from "./subscriptions.service";
import { SubscriptionsAiTools } from "./subscriptions.ai-tools";

/** Assinaturas recorrentes (E07) pela API. Exporta o `SubscriptionsService`. */
@Module({
  imports: [CategoriesModule, TransactionsModule],
  controllers: [SubscriptionsController],
  providers: [SubscriptionsAiTools, SubscriptionsService, SubscriptionsRepository],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
