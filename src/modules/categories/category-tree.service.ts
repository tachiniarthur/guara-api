import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import { type CategoryNames, categoryNames } from "@/shared/categories";
import { CategoriesRepository } from "./categories.repository";
import { toCategoryTree } from "./categories.service";

/**
 * Árvore das categorias no executor de quem chama (`withUser()` ou `ServiceDatabase`), para
 * somar subcategoria na mãe também no worker (tetos, E08).
 */
@Injectable()
export class CategoryTreeService {
  constructor(private readonly repository: CategoriesRepository) {}

  async tree(db: DbExecutor): Promise<CategoryNames> {
    return categoryNames(toCategoryTree(await this.repository.list(db)));
  }
}
