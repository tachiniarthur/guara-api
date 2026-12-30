import { Module } from "@nestjs/common";
import { AccountsModule } from "@/modules/accounts/accounts.module";
import { CategoriesController } from "./categories.controller";
import { CategoriesRepository } from "./categories.repository";
import { CategoriesService } from "./categories.service";
import { CategorizationService } from "./categorization.service";
import { CategoryTreeService } from "./category-tree.service";
import { CategoryRulesController } from "./category-rules.controller";
import { CategoryRulesRepository } from "./category-rules.repository";
import { CategoryRulesService } from "./category-rules.service";

/**
 * Categorias, regras do usuário e categorização (contrato C2). Exporta o `CategoriesService`,
 * o `CategoryRulesService` (a correção de lançamento cria regra) e o `CategorizationService`.
 */
@Module({
  imports: [AccountsModule],
  controllers: [CategoriesController, CategoryRulesController],
  providers: [
    CategoriesService,
    CategoriesRepository,
    CategorizationService,
    CategoryTreeService,
    CategoryRulesService,
    CategoryRulesRepository,
  ],
  exports: [CategoriesService, CategoryRulesService, CategorizationService, CategoryTreeService],
})
export class CategoriesModule {}
