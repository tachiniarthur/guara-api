import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import { CategoriesRepository } from "./categories.repository";

export interface CategoryTree {
  /** Nome pt-BR de cada categoria e subcategoria. */
  nameOf: Map<string, string>;
  /** Categoria mãe de cada id (`null` nas de cima). */
  parentOf: Map<string, string | null>;
  /** Subcategorias de cada categoria de cima. */
  childrenOf: Map<string, string[]>;
}

/**
 * Árvore das categorias no executor de quem chama (`withUser()` ou `ServiceDatabase`), para
 * somar subcategoria na mãe também no worker (tetos, E08).
 */
@Injectable()
export class CategoryTreeService {
  constructor(private readonly repository: CategoriesRepository) {}

  async tree(db: DbExecutor): Promise<CategoryTree> {
    const rows = await this.repository.list(db);
    const tree: CategoryTree = { nameOf: new Map(), parentOf: new Map(), childrenOf: new Map() };
    for (const row of rows) {
      tree.nameOf.set(row.id, row.name);
      tree.parentOf.set(row.id, row.parentId);
      if (row.parentId) {
        tree.childrenOf.set(row.parentId, [...(tree.childrenOf.get(row.parentId) ?? []), row.id]);
      } else if (!tree.childrenOf.has(row.id)) {
        tree.childrenOf.set(row.id, []);
      }
    }
    return tree;
  }
}
