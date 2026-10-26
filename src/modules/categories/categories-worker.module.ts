import { Module } from "@nestjs/common";
import { CategoriesRepository } from "./categories.repository";
import { CategorizationService } from "./categorization.service";
import { CategoryTreeService } from "./category-tree.service";
import { CategoryRulesRepository } from "./category-rules.repository";

/** Categorização no worker: o sync de lançamentos importa este módulo e chama o `categorize`. */
@Module({
  providers: [
    CategoriesRepository,
    CategoryRulesRepository,
    CategorizationService,
    CategoryTreeService,
  ],
  exports: [CategorizationService, CategoryTreeService],
})
export class CategoriesWorkerModule {}
