import { sql } from "drizzle-orm";
import { bigint, check, date, index, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { ownerPolicies, timestamps, userIdColumn } from "./_shared";
import { categories } from "./categories";

const cents = (name: string) => bigint(name, { mode: "number" });
const day = (name: string) => date(name, { mode: "string" });

/**
 * Gastos futuros: gastos fixos que a pessoa cadastra (parcela do carro até 2031) ou aceita de uma
 * sugestão de gasto recorrente dos lançamentos. Só entram na projeção dos meses depois do atual.
 * Meses guardados como o dia 1. `dismissed` = sugestão recusada ("não é um gasto fixo") ou gasto
 * futuro sugerido que foi apagado: a sugestão não volta (uma linha por estabelecimento).
 */
export const plannedExpenses = pgTable(
  "planned_expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    name: text("name").notNull(),
    amountCents: cents("amount_cents").notNull(),
    categoryId: text("category_id").references(() => categories.id),
    startMonth: day("start_month").notNull(),
    /** Último mês, inclusive; `null` = sem fim. */
    endMonth: day("end_month"),
    source: text("source").notNull(),
    /** Estabelecimento normalizado da sugestão de onde veio (só `detected`). */
    merchantKey: text("merchant_key"),
    status: text("status").notNull().default("active"),
    ...timestamps,
  },
  (t) => [
    unique("planned_expenses_user_merchant_key").on(t.userId, t.merchantKey),
    index("planned_expenses_user_id_status_idx").on(t.userId, t.status),
    index("planned_expenses_category_id_idx").on(t.categoryId),
    check("planned_expenses_amount_check", sql`${t.amountCents} > 0`),
    check("planned_expenses_name_check", sql`char_length(${t.name}) between 1 and 80`),
    check(
      "planned_expenses_months_check",
      sql`extract(day from ${t.startMonth}) = 1 and (${t.endMonth} is null or (extract(day from ${t.endMonth}) = 1 and ${t.endMonth} >= ${t.startMonth}))`,
    ),
    check("planned_expenses_source_check", sql`${t.source} in ('manual', 'detected')`),
    check(
      "planned_expenses_merchant_key_check",
      sql`(${t.source} = 'detected') = (${t.merchantKey} is not null)`,
    ),
    check("planned_expenses_status_check", sql`${t.status} in ('active', 'dismissed')`),
    ...ownerPolicies("planned_expenses", t.userId),
  ],
).enableRLS();

export type PlannedExpenseRow = typeof plannedExpenses.$inferSelect;
