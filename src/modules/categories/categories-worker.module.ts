import { Module } from "@nestjs/common";
import { TransactionsModule } from "@/modules/transactions/transactions.module";
import { CategoriesRepository } from "./categories.repository";
import { CategorizationService } from "./categorization.service";
import { CategoryRuleApplier } from "./category-rule-applier";
import { CategoryTreeService } from "./category-tree.service";
import { CategoryRulesRepository } from "./category-rules.repository";

/** Categorização no worker: o sync de lançamentos importa este módulo e chama o `categorize`. */
@Module({
  imports: [TransactionsModule],
  providers: [
    CategoriesRepository,
    CategoryRulesRepository,
    CategorizationService,
    CategoryTreeService,
    CategoryRuleApplier,
  ],
  exports: [CategorizationService, CategoryTreeService, CategoryRuleApplier],
})
export class CategoriesWorkerModule {}
