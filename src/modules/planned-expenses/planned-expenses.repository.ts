import { Injectable } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import { type DbExecutor, lockUserResource, schema } from "@/infra/database";

const { plannedExpenses } = schema;

export type PlannedExpenseRow = typeof plannedExpenses.$inferSelect;
export type NewPlannedExpense = Omit<
  typeof plannedExpenses.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/** SQL dos gastos futuros. Todo método filtra por `userId`, além do RLS. */
@Injectable()
export class PlannedExpensesRepository {
  listActive(db: DbExecutor, userId: string): Promise<PlannedExpenseRow[]> {
    return db
      .select()
      .from(plannedExpenses)
      .where(and(eq(plannedExpenses.userId, userId), eq(plannedExpenses.status, "active")))
      .orderBy(asc(plannedExpenses.startMonth), asc(plannedExpenses.name), asc(plannedExpenses.id));
  }

  async find(db: DbExecutor, userId: string, id: string): Promise<PlannedExpenseRow | null> {
    const [row] = await db
      .select()
      .from(plannedExpenses)
      .where(
        and(
          eq(plannedExpenses.userId, userId),
          eq(plannedExpenses.id, id),
          eq(plannedExpenses.status, "active"),
        ),
      );
    return row ?? null;
  }

  async byMerchantKey(
    db: DbExecutor,
    userId: string,
    merchantKey: string,
  ): Promise<PlannedExpenseRow | null> {
    const [row] = await db
      .select()
      .from(plannedExpenses)
      .where(and(eq(plannedExpenses.userId, userId), eq(plannedExpenses.merchantKey, merchantKey)));
    return row ?? null;
  }

  /** Estabelecimentos já aceitos ou recusados (as sugestões não os repetem). */
  async merchantKeys(db: DbExecutor, userId: string): Promise<string[]> {
    const rows = await db
      .select({ merchantKey: plannedExpenses.merchantKey })
      .from(plannedExpenses)
      .where(eq(plannedExpenses.userId, userId));
    return rows.flatMap((row) => (row.merchantKey ? [row.merchantKey] : []));
  }

  /** Serializa quem cria, aceita ou recusa: o teto e a sugestão são conferidos antes de gravar. */
  lockUserPlannedExpenses(db: DbExecutor, userId: string): Promise<void> {
    return lockUserResource(db, "planned-expenses", userId);
  }

  countActive(db: DbExecutor, userId: string): Promise<number> {
    return db.$count(
      plannedExpenses,
      and(eq(plannedExpenses.userId, userId), eq(plannedExpenses.status, "active")),
    );
  }

  async insert(
    db: DbExecutor,
    userId: string,
    values: NewPlannedExpense,
  ): Promise<PlannedExpenseRow> {
    const [row] = await db
      .insert(plannedExpenses)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  async update(
    db: DbExecutor,
    userId: string,
    id: string,
    patch: Partial<NewPlannedExpense>,
  ): Promise<PlannedExpenseRow | null> {
    const [row] = await db
      .update(plannedExpenses)
      .set(patch)
      .where(and(eq(plannedExpenses.userId, userId), eq(plannedExpenses.id, id)))
      .returning();
    return row ?? null;
  }

  async remove(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(plannedExpenses)
      .where(and(eq(plannedExpenses.userId, userId), eq(plannedExpenses.id, id)))
      .returning({ id: plannedExpenses.id });
    return rows.length > 0;
  }
}
