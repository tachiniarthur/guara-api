import { and, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { schema } from "@/infra/database";
import { SpendingDetectionService } from "@/modules/spending/spending-detection.service";
import { addMonthsToDayKey } from "@/shared/dates";
import { SPENDING_DEBIT_KINDS } from "@/shared/spending";
import type { SeedContext, Seeder } from "./seeder";

const { budgets, categories, transactions } = schema;

const AVERAGE_MONTHS = 3;
const LIMIT_STEP_CENTS = 5_000;

/** Arredonda um teto para baixo, em R$ 50. */
const roundLimit = (cents: number) =>
  Math.max(Math.floor(cents / LIMIT_STEP_CENTS) * LIMIT_STEP_CENTS, LIMIT_STEP_CENTS);

/**
 * Tetos calculados dos lançamentos: a média dos 3 meses fechados de cada categoria vezes uma
 * folga (um teto perto do limite, outros folgados) e o teto total do mês. No fim confere o mês,
 * como o sync faria, e avisa os que já passaram. Rode depois do `BankingSeeder`; sem
 * lançamentos, não cria nada.
 */
export const BudgetsSeeder: Seeder = {
  name: "BudgetsSeeder",
  async run(ctx) {
    const { app, db, userId, data, log } = ctx;
    const average = await averageByCategory(ctx);
    const total = [...average.values()].reduce((sum, value) => sum + value, 0);
    const values = data.portfolio.budgets.flatMap((rule) => {
      const base = rule.categoryId === null ? total : average.get(rule.categoryId);
      return base
        ? [{ userId, categoryId: rule.categoryId, limitCents: roundLimit(base * rule.factor) }]
        : [];
    });
    if (values.length === 0)
      return log("sem lançamentos: nenhum teto criado (rode o BankingSeeder)");
    await db.insert(budgets).values(values).onConflictDoNothing();
    await app.get(SpendingDetectionService, { strict: false }).checkBudgets(userId);
    log(`${values.length} tetos`);
  },
};

/** Gasto médio por mês, em centavos, de cada categoria de primeiro nível. */
async function averageByCategory({
  db,
  userId,
  today,
}: SeedContext): Promise<ReadonlyMap<string, number>> {
  const from = `${addMonthsToDayKey(today, -AVERAGE_MONTHS).slice(0, 7)}-01`;
  const until = `${today.slice(0, 7)}-01`;
  const topCategory = sql<string>`coalesce(${categories.parentId}, ${categories.id})`;
  const rows = await db
    .select({ category: topCategory, total: sql<string>`sum(${transactions.amountCents})` })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.direction, "debit"),
        inArray(transactions.kind, [...SPENDING_DEBIT_KINDS]),
        isNotNull(transactions.categoryId),
        gte(transactions.occurredOn, from),
        lt(transactions.occurredOn, until),
        eq(categories.kind, "expense"),
      ),
    )
    .groupBy(topCategory);
  return new Map(rows.map((row) => [row.category, Number(row.total) / AVERAGE_MONTHS]));
}
