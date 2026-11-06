import { and, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { schema } from "@/infra/database";
import { addMonthsToDayKey } from "@/shared/dates";
import { SPENDING_DEBIT_KINDS } from "@/shared/spending";
import type { Seeder } from "./seeder";

const { budgets, categories, transactions } = schema;

/** Arredonda um teto para baixo, em R$ 50. */
const roundLimit = (cents: number) => Math.max(Math.floor(cents / 5_000) * 5_000, 5_000);

/**
 * Tetos calculados dos lançamentos: a média dos 3 meses fechados de cada categoria vezes uma
 * folga (um teto perto do limite, outros folgados) e o teto total do mês. Rode depois do
 * `BankingSeeder`; sem lançamentos, não cria nada.
 */
export const BudgetsSeeder: Seeder = {
  name: "BudgetsSeeder",
  async run({ db, userId, today, data: { portfolio }, log }) {
    const from = `${addMonthsToDayKey(today, -3).slice(0, 7)}-01`;
    const until = `${today.slice(0, 7)}-01`;
    const top = sql<string>`coalesce(${categories.parentId}, ${categories.id})`;
    const rows = await db
      .select({ category: top, total: sql<string>`sum(${transactions.amountCents})` })
      .from(transactions)
      .innerJoin(categories, eq(categories.id, transactions.categoryId))
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.direction, "debit"),
          inArray(transactions.kind, [...SPENDING_DEBIT_KINDS]),
          isNotNull(transactions.categoryId),
          gte(transactions.occurredOn, from),
          sql`${transactions.occurredOn} < ${until}`,
          eq(categories.kind, "expense"),
        ),
      )
      .groupBy(top);
    const average = new Map(rows.map((row) => [row.category, Number(row.total) / 3]));
    const total = [...average.values()].reduce((sum, value) => sum + value, 0);
    const values = portfolio.budgets.flatMap((rule) => {
      const base = rule.categoryId === null ? total : average.get(rule.categoryId);
      return base
        ? [{ userId, categoryId: rule.categoryId, limitCents: roundLimit(base * rule.factor) }]
        : [];
    });
    if (values.length === 0)
      return log("sem lançamentos: nenhum teto criado (rode o BankingSeeder)");
    await db.insert(budgets).values(values).onConflictDoNothing();
    log(`${values.length} tetos`);
  },
};
