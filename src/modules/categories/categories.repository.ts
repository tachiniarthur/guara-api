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
}
