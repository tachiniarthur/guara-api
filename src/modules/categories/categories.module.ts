import { Module } from "@nestjs/common";
import { CategoriesController } from "./categories.controller";
import { CategoriesRepository } from "./categories.repository";
import { CategoriesService } from "./categories.service";
import { CategorizationService } from "./categorization.service";

/**
 * Categorias e categorização (contrato C2). Exporta o `CategoriesService` e o
 * `CategorizationService` (o sync de lançamentos chama o `categorize`).
 */
@Module({
  controllers: [CategoriesController],
  providers: [CategoriesService, CategoriesRepository, CategorizationService],
  exports: [CategoriesService, CategorizationService],
})
export class CategoriesModule {}
