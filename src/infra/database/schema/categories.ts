import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  check,
  index,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { globalReadPolicy, ownerPolicies, timestamps, userIdColumn } from "./_shared";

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

/**
 * Catálogo de categorias de um provedor (Malvo: ids de 8 dígitos, `05000000` = Transfers) e a
 * categoria do Guará equivalente. O worker preenche o catálogo pelo `GET /categories` do Malvo;
 * `category_id` nulo = ainda sem equivalência (vale a do pai, `XX000000`, ou as palavras-chave).
 * Tabela global: só migração e worker escrevem.
 */
export const providerCategories = pgTable(
  "provider_categories",
  {
    provider: text("provider").notNull(),
    providerCategoryId: text("provider_category_id").notNull(),
    parentProviderCategoryId: text("parent_provider_category_id"),
    /** Nome como o provedor mandou (inglês no Malvo). */
    name: text("name").notNull(),
    categoryId: text("category_id").references(() => categories.id),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.providerCategoryId] }),
    index("provider_categories_category_id_idx").on(t.categoryId),
    check("provider_categories_provider_check", sql`${t.provider} in ('malvo')`),
    check(
      "provider_categories_id_check",
      sql`${t.providerCategoryId} ~ '^[0-9]{8}$' and (${t.parentProviderCategoryId} is null or ${t.parentProviderCategoryId} ~ '^[0-9]{8}$')`,
    ),
    globalReadPolicy("provider_categories"),
  ],
).enableRLS();

export type ProviderCategoryRow = typeof providerCategories.$inferSelect;

/**
 * Regras de categorização do usuário ("aplicar aos próximos"): casam pelo estabelecimento
 * normalizado (`merchant`, igual) ou por um texto na descrição (`description`, palavra inteira),
 * opcionalmente só numa conta e numa faixa de valor. Têm prioridade sobre o provedor e as
 * palavras-chave. O `pattern` é gravado já normalizado (`shared/categories`).
 */
export const categoryRules = pgTable(
  "category_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id),
    matchType: text("match_type").notNull(),
    pattern: text("pattern").notNull(),
    /** Conta (do C1) a que a regra se limita; sem FK até a tabela de contas existir. */
    accountId: uuid("account_id"),
    minAmountCents: bigint("min_amount_cents", { mode: "number" }),
    maxAmountCents: bigint("max_amount_cents", { mode: "number" }),
    ...timestamps,
  },
  (t) => [
    index("category_rules_user_id_idx").on(t.userId),
    index("category_rules_category_id_idx").on(t.categoryId),
    unique("category_rules_user_match_key")
      .on(t.userId, t.matchType, t.pattern, t.accountId)
      .nullsNotDistinct(),
    check("category_rules_match_type_check", sql`${t.matchType} in ('merchant', 'description')`),
    check("category_rules_pattern_check", sql`char_length(${t.pattern}) between 2 and 120`),
    check(
      "category_rules_amount_check",
      sql`(${t.minAmountCents} is null or ${t.minAmountCents} >= 0) and (${t.maxAmountCents} is null or ${t.maxAmountCents} >= 0) and (${t.minAmountCents} is null or ${t.maxAmountCents} is null or ${t.minAmountCents} <= ${t.maxAmountCents})`,
    ),
    ...ownerPolicies("category_rules", t.userId),
  ],
).enableRLS();

export type CategoryRuleRow = typeof categoryRules.$inferSelect;
