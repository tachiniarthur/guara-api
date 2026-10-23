import { sql } from "drizzle-orm";
import { type AnyPgColumn, check, index, pgTable, smallint, text } from "drizzle-orm/pg-core";
import { globalReadPolicy, timestamps } from "./_shared";

/**
 * Categorias de gasto e de receita (tabela global, sem `user_id`). O `id` é um slug estável em
 * inglês e é o que os lançamentos guardam; o nome é pt-BR. Subcategoria aponta para a categoria
 * pelo `parent_id` (um nível só). A lista inicial é inserida na migração; quem escreve depois é
 * só migração ou worker.
 */
export const categories = pgTable(
  "categories",
  {
    id: text("id").primaryKey(),
    parentId: text("parent_id").references((): AnyPgColumn => categories.id),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    sortOrder: smallint("sort_order").notNull(),
    ...timestamps,
  },
  (t) => [
    index("categories_parent_id_idx").on(t.parentId),
    check("categories_id_check", sql`${t.id} ~ '^[a-z][a-z_]*$'`),
    check("categories_kind_check", sql`${t.kind} in ('expense', 'income', 'transfer')`),
    check("categories_parent_check", sql`${t.parentId} is null or ${t.parentId} <> ${t.id}`),
    globalReadPolicy("categories"),
  ],
).enableRLS();

export type CategoryRow = typeof categories.$inferSelect;
