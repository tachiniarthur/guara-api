import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  pgTable,
  smallint,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import {
  createdAtOnly,
  ownedParentPolicies,
  ownerPolicies,
  timestamps,
  userIdColumn,
} from "./_shared";
import { categories } from "./categories";
import { notifications } from "./notifications";

/**
 * Tetos de gasto mensais (E08): um por categoria (de cima) ou o total do mês (`category_id`
 * nulo). Recomeçam todo dia 1 em São Paulo.
 */
export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    /** `null` = teto total do mês. */
    categoryId: text("category_id").references(() => categories.id),
    limitCents: bigint("limit_cents", { mode: "number" }).notNull(),
    ...timestamps,
  },
  (t) => [
    unique("budgets_user_category_key").on(t.userId, t.categoryId).nullsNotDistinct(),
    index("budgets_category_id_idx").on(t.categoryId),
    check("budgets_limit_check", sql`${t.limitCents} > 0`),
    ...ownerPolicies("budgets", t.userId),
  ],
).enableRLS();

/**
 * Cada aviso de teto enviado (só inserção): um por teto, mês e faixa. O worker insere com
 * `on conflict do nothing` e só notifica quando a linha é nova, então rodar o job de novo não
 * repete aviso, e recategorizar depois não "desenvia".
 */
export const budgetNotices = pgTable(
  "budget_notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    budgetId: uuid("budget_id")
      .notNull()
      .references(() => budgets.id, { onDelete: "cascade" }),
    /** Primeiro dia do mês (São Paulo). */
    month: date("month", { mode: "string" }).notNull(),
    /** Faixa do teto em %, 80 ou 100. */
    band: smallint("band").notNull(),
    notificationId: uuid("notification_id").references(() => notifications.id, {
      onDelete: "set null",
    }),
    ...createdAtOnly,
  },
  (t) => [
    unique("budget_notices_budget_month_band_key").on(t.budgetId, t.month, t.band),
    index("budget_notices_user_id_month_idx").on(t.userId, t.month),
    index("budget_notices_notification_id_idx").on(t.notificationId),
    check("budget_notices_band_check", sql`${t.band} in (80, 100)`),
    check("budget_notices_month_check", sql`extract(day from ${t.month}) = 1`),
    ...ownerPolicies("budget_notices", t.userId),
    ...ownedParentPolicies("budget_notices", t.budgetId, {
      table: "budgets",
      id: "id",
      userId: "user_id",
    }),
  ],
).enableRLS();

export type BudgetRow = typeof budgets.$inferSelect;
export type BudgetNoticeRow = typeof budgetNotices.$inferSelect;
