import { Module } from "@nestjs/common";
import { CategoriesModule } from "@/modules/categories/categories.module";
import { SubscriptionsController } from "./subscriptions.controller";
import { SubscriptionsRepository } from "./subscriptions.repository";
import { SubscriptionsService } from "./subscriptions.service";

/** Assinaturas recorrentes (E07) pela API. Exporta o `SubscriptionsService`. */
@Module({
  imports: [CategoriesModule],
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService, SubscriptionsRepository],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
