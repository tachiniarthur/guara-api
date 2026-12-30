import { Injectable } from "@nestjs/common";
import { and, asc, eq, sql } from "drizzle-orm";
import { type DbExecutor, lockUserResource, schema } from "@/infra/database";

const { belongings } = schema;

export type BelongingRow = typeof belongings.$inferSelect;
export type NewBelonging = Omit<
  typeof belongings.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/** SQL dos bens. Todo método filtra por `userId` explicitamente, além do RLS. */
@Injectable()
export class BelongingsRepository {
  list(db: DbExecutor, userId: string): Promise<BelongingRow[]> {
    return db
      .select()
      .from(belongings)
      .where(eq(belongings.userId, userId))
      .orderBy(asc(belongings.createdAt), asc(belongings.id));
  }

  async find(db: DbExecutor, userId: string, id: string): Promise<BelongingRow | null> {
    const [row] = await db
      .select()
      .from(belongings)
      .where(and(eq(belongings.userId, userId), eq(belongings.id, id)));
    return row ?? null;
  }

  /** Serializa os cadastros do mesmo usuário (o teto de bens é conferido por contagem). */
  lockUserBelongings(db: DbExecutor, userId: string): Promise<void> {
    return lockUserResource(db, "belongings", userId);
  }

  countForUser(db: DbExecutor, userId: string): Promise<number> {
    return db.$count(belongings, eq(belongings.userId, userId));
  }

  async insert(db: DbExecutor, userId: string, values: NewBelonging): Promise<BelongingRow> {
    const [row] = await db
      .insert(belongings)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  async update(
    db: DbExecutor,
    userId: string,
    id: string,
    patch: Partial<NewBelonging>,
  ): Promise<BelongingRow | null> {
    const [row] = await db
      .update(belongings)
      .set(patch)
      .where(and(eq(belongings.userId, userId), eq(belongings.id, id)))
      .returning();
    return row ?? null;
  }

  async remove(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(belongings)
      .where(and(eq(belongings.userId, userId), eq(belongings.id, id)))
      .returning({ id: belongings.id });
    return rows.length > 0;
  }

  async totals(
    db: DbExecutor,
    userId: string,
  ): Promise<{ count: number; valueCents: number; debtCents: number }> {
    const [row] = await db
      .select({
        count: sql<string>`count(*)`,
        value: sql<string>`coalesce(sum(${belongings.valueCents}), 0)`,
        debt: sql<string>`coalesce(sum(${belongings.debtCents}), 0)`,
      })
      .from(belongings)
      .where(eq(belongings.userId, userId));
    return {
      count: Number(row?.count ?? 0),
      valueCents: Number(row?.value ?? 0),
      debtCents: Number(row?.debt ?? 0),
    };
  }
}
