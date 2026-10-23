import { Injectable } from "@nestjs/common";
import { asc } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { categories } = schema;

export type CategoryRow = typeof categories.$inferSelect;

/** SQL das categorias (tabela global: sem filtro de usuário). */
@Injectable()
export class CategoriesRepository {
  list(db: DbExecutor): Promise<CategoryRow[]> {
    return db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.id));
  }

  /** Ids de todas as categorias e subcategorias. */
  async ids(db: DbExecutor): Promise<Set<string>> {
    const rows = await db.select({ id: categories.id }).from(categories);
    return new Set(rows.map((row) => row.id));
  }
}
