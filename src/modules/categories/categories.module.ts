import { Module } from "@nestjs/common";
import { CategoriesController } from "./categories.controller";
import { CategoriesRepository } from "./categories.repository";
import { CategoriesService } from "./categories.service";
import { CategorizationService } from "./categorization.service";
import { CategoryRulesController } from "./category-rules.controller";
import { CategoryRulesRepository } from "./category-rules.repository";
import { CategoryRulesService } from "./category-rules.service";

/**
 * Categorias, regras do usuário e categorização (contrato C2). Exporta o `CategoriesService`,
 * o `CategoryRulesService` (a correção de lançamento cria regra) e o `CategorizationService`.
 */
@Module({
  controllers: [CategoriesController, CategoryRulesController],
  providers: [
    CategoriesService,
    CategoriesRepository,
    CategorizationService,
    CategoryRulesService,
    CategoryRulesRepository,
  ],
  exports: [CategoriesService, CategoryRulesService, CategorizationService],
})
export class CategoriesModule {}
