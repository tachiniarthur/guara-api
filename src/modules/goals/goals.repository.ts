import { Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { goals, goalPositions } = schema;

export type GoalRow = typeof goals.$inferSelect;
export type GoalWithPositions = GoalRow & { positionIds: string[] };
export type NewGoal = Pick<
  GoalRow,
  | "name"
  | "targetCents"
  | "targetDate"
  | "simulationId"
  | "progressSource"
  | "currentAmountCents"
  | "currentAmountDate"
  | "targetConversion"
>;
export type GoalPatch = Partial<Omit<NewGoal, "simulationId">>;

/** SQL das metas. Todo método recebe o executor do `withUser()` e filtra por `userId`. */
@Injectable()
export class GoalsRepository {
  async list(db: DbExecutor, userId: string): Promise<GoalWithPositions[]> {
    const rows = await db
      .select()
      .from(goals)
      .where(eq(goals.userId, userId))
      .orderBy(asc(goals.targetDate), asc(goals.createdAt), asc(goals.id));
    const links = await db
      .select({ goalId: goalPositions.goalId, positionId: goalPositions.positionId })
      .from(goalPositions)
      .where(eq(goalPositions.userId, userId))
      .orderBy(asc(goalPositions.createdAt), asc(goalPositions.positionId));
    const byGoal = new Map<string, string[]>();
    for (const link of links) {
      byGoal.set(link.goalId, [...(byGoal.get(link.goalId) ?? []), link.positionId]);
    }
    return rows.map((row) => ({ ...row, positionIds: byGoal.get(row.id) ?? [] }));
  }

  async find(db: DbExecutor, userId: string, id: string): Promise<GoalWithPositions | null> {
    const [row] = await db
      .select()
      .from(goals)
      .where(and(eq(goals.userId, userId), eq(goals.id, id)));
    if (!row) return null;
    return { ...row, positionIds: await this.positionIds(db, userId, id) };
  }

  async count(db: DbExecutor, userId: string): Promise<number> {
    const [row] = await db
      .select({ count: sql<string>`count(*)` })
      .from(goals)
      .where(eq(goals.userId, userId));
    return Number(row?.count ?? 0);
  }

  /**
   * Serializa as criações do mesmo usuário até o fim da transação (o limite do plano é
   * conferido por contagem). Lock de transação: seguro com o pooler em modo transação.
   */
  async lockUserGoals(db: DbExecutor, userId: string): Promise<void> {
    await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`goals:${userId}`}))`);
  }

  async insert(db: DbExecutor, userId: string, values: NewGoal): Promise<GoalRow> {
    const [row] = await db
      .insert(goals)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  async update(
    db: DbExecutor,
    userId: string,
    id: string,
    patch: GoalPatch,
  ): Promise<GoalRow | null> {
    const [row] = await db
      .update(goals)
      .set(patch)
      .where(and(eq(goals.userId, userId), eq(goals.id, id)))
      .returning();
    return row ?? null;
  }

  async remove(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(goals)
      .where(and(eq(goals.userId, userId), eq(goals.id, id)))
      .returning({ id: goals.id });
    return rows.length > 0;
  }

  /** Das posições pedidas, as que já contam para outra meta. */
  async positionsInOtherGoals(
    db: DbExecutor,
    userId: string,
    goalId: string | null,
    positionIds: string[],
  ): Promise<string[]> {
    if (positionIds.length === 0) return [];
    const rows = await db
      .select({ positionId: goalPositions.positionId })
      .from(goalPositions)
      .where(
        and(
          eq(goalPositions.userId, userId),
          inArray(goalPositions.positionId, positionIds),
          goalId ? ne(goalPositions.goalId, goalId) : undefined,
        ),
      );
    return rows.map((row) => row.positionId);
  }

  /** Troca a lista inteira de posições da meta. */
  async replacePositions(
    db: DbExecutor,
    userId: string,
    goalId: string,
    positionIds: string[],
  ): Promise<void> {
    await db
      .delete(goalPositions)
      .where(and(eq(goalPositions.userId, userId), eq(goalPositions.goalId, goalId)));
    if (positionIds.length === 0) return;
    await db
      .insert(goalPositions)
      .values(positionIds.map((positionId) => ({ goalId, positionId, userId })));
  }

  private async positionIds(db: DbExecutor, userId: string, goalId: string): Promise<string[]> {
    const rows = await db
      .select({ positionId: goalPositions.positionId })
      .from(goalPositions)
      .where(and(eq(goalPositions.userId, userId), eq(goalPositions.goalId, goalId)))
      .orderBy(asc(goalPositions.createdAt), asc(goalPositions.positionId));
    return rows.map((row) => row.positionId);
  }
}
