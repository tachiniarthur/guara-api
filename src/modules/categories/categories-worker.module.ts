import { Module } from "@nestjs/common";
import { CategoriesRepository } from "./categories.repository";
import { CategorizationService } from "./categorization.service";

/** Categorização no worker: o sync de lançamentos importa este módulo e chama o `categorize`. */
@Module({
  providers: [CategoriesRepository, CategorizationService],
  exports: [CategorizationService],
})
export class CategoriesWorkerModule {}
