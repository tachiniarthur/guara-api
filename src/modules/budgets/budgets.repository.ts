import { Injectable } from "@nestjs/common";
import { and, asc, eq, sql } from "drizzle-orm";
import { type DbExecutor, lockUserResource, schema } from "@/infra/database";

const { budgets, budgetNotices } = schema;

export type BudgetRow = typeof budgets.$inferSelect;

/** SQL dos tetos e dos avisos enviados. Todo método filtra por `userId`, além do RLS. */
@Injectable()
export class BudgetsRepository {
  list(db: DbExecutor, userId: string): Promise<BudgetRow[]> {
    return db
      .select()
      .from(budgets)
      .where(eq(budgets.userId, userId))
      .orderBy(sql`${budgets.categoryId} is not null`, asc(budgets.categoryId), asc(budgets.id));
  }

  async find(db: DbExecutor, userId: string, id: string): Promise<BudgetRow | null> {
    const [row] = await db
      .select()
      .from(budgets)
      .where(and(eq(budgets.userId, userId), eq(budgets.id, id)));
    return row ?? null;
  }

  /** Serializa as criações do mesmo usuário (o limite do plano é conferido por contagem). */
  lockUserBudgets(db: DbExecutor, userId: string): Promise<void> {
    return lockUserResource(db, "budgets", userId);
  }

  countForUser(db: DbExecutor, userId: string): Promise<number> {
    return db.$count(budgets, eq(budgets.userId, userId));
  }

  async insert(
    db: DbExecutor,
    userId: string,
    values: { categoryId: string | null; limitCents: number },
  ): Promise<BudgetRow> {
    const [row] = await db
      .insert(budgets)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  async update(
    db: DbExecutor,
    userId: string,
    id: string,
    limitCents: number,
  ): Promise<BudgetRow | null> {
    const [row] = await db
      .update(budgets)
      .set({ limitCents })
      .where(and(eq(budgets.userId, userId), eq(budgets.id, id)))
      .returning();
    return row ?? null;
  }

  async remove(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(budgets)
      .where(and(eq(budgets.userId, userId), eq(budgets.id, id)))
      .returning({ id: budgets.id });
    return rows.length > 0;
  }

  /** Faixas já avisadas de cada teto no mês (primeiro dia). */
  async noticesIn(db: DbExecutor, userId: string, month: string): Promise<Map<string, number[]>> {
    const rows = await db
      .select({ budgetId: budgetNotices.budgetId, band: budgetNotices.band })
      .from(budgetNotices)
      .where(and(eq(budgetNotices.userId, userId), eq(budgetNotices.month, month)));
    const byBudget = new Map<string, number[]>();
    for (const row of rows) {
      byBudget.set(
        row.budgetId,
        [...(byBudget.get(row.budgetId) ?? []), row.band].sort((a, b) => a - b),
      );
    }
    return byBudget;
  }

  /** Grava o aviso se ainda não existe. `id` do aviso novo, ou `null` se já tinha. */
  async claimNotice(
    db: DbExecutor,
    userId: string,
    budgetId: string,
    month: string,
    band: number,
  ): Promise<string | null> {
    const [row] = await db
      .insert(budgetNotices)
      .values({ userId, budgetId, month, band })
      .onConflictDoNothing({
        target: [budgetNotices.budgetId, budgetNotices.month, budgetNotices.band],
      })
      .returning({ id: budgetNotices.id });
    return row?.id ?? null;
  }

  async linkNotification(
    db: DbExecutor,
    userId: string,
    noticeId: string,
    notificationId: string,
  ): Promise<void> {
    await db
      .update(budgetNotices)
      .set({ notificationId })
      .where(and(eq(budgetNotices.userId, userId), eq(budgetNotices.id, noticeId)));
  }
}
