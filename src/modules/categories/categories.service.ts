import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import type { Category, CategoryListResponse } from "@/shared/schemas";
import { CategoriesRepository, type CategoryRow } from "./categories.repository";

/** Monta a árvore: categorias na ordem, cada uma com as suas subcategorias na ordem. */
export function toCategoryTree(rows: CategoryRow[]): Category[] {
  const children = new Map<string, CategoryRow[]>();
  for (const row of rows) {
    if (row.parentId) children.set(row.parentId, [...(children.get(row.parentId) ?? []), row]);
  }
  return rows
    .filter((row) => row.parentId === null)
    .map((row) => ({
      id: row.id,
      name: row.name,
      kind: row.kind as Category["kind"],
      subcategories: (children.get(row.id) ?? []).map((child) => ({
        id: child.id,
        name: child.name,
      })),
    }));
}

/** Categorias de gasto e de receita (lista global). */
@Injectable()
export class CategoriesService {
  constructor(
    private readonly database: Database,
    private readonly repository: CategoriesRepository,
  ) {}

  async list(userId: string): Promise<CategoryListResponse> {
    const rows = await this.database.withUser(userId, (tx) => this.repository.list(tx));
    return { data: toCategoryTree(rows) };
  }

  /** 422 quando a categoria (ou subcategoria) não existe. */
  async assertExists(userId: string, categoryId: string): Promise<void> {
    const known = await this.database.withUser(userId, (tx) => this.repository.ids(tx));
    if (!known.has(categoryId)) {
      throw AppException.invalidField("categoryId", "Categoria desconhecida.");
    }
  }
}
