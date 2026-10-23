import { Injectable } from "@nestjs/common";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { belongings } = schema;

export type BelongingRow = typeof belongings.$inferSelect;
export type NewBelonging = Omit<
  typeof belongings.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/** Veículo com valor pela FIPE, como o job mensal precisa. */
export interface FipeVehicleRow {
  id: string;
  userId: string;
  vehicleType: string;
  fipeCode: string;
  yearCode: string;
  valueCents: number;
  fipeReference: string | null;
}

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

  /**
   * Worker (conexão de serviço): uma página dos veículos com valor pela FIPE, de todos os
   * usuários, em ordem de id. A atualização de cada um filtra pelo `user_id` dele.
   */
  async fipeVehiclesPage(
    db: DbExecutor,
    afterId: string | null,
    limit: number,
  ): Promise<FipeVehicleRow[]> {
    const rows = await db
      .select({
        id: belongings.id,
        userId: belongings.userId,
        vehicleType: belongings.fipeVehicleType,
        fipeCode: belongings.fipeCode,
        yearCode: belongings.fipeYearCode,
        valueCents: belongings.valueCents,
        fipeReference: belongings.fipeReference,
      })
      .from(belongings)
      .where(
        and(eq(belongings.valueSource, "fipe"), afterId ? gt(belongings.id, afterId) : undefined),
      )
      .orderBy(asc(belongings.id))
      .limit(limit);
    // A constraint garante as três colunas quando o valor é da FIPE.
    return rows.map((row) => ({
      ...row,
      vehicleType: row.vehicleType!,
      fipeCode: row.fipeCode!,
      yearCode: row.yearCode!,
    }));
  }

  /** Worker: grava o valor novo da FIPE, só se o bem ainda estiver na FIPE. */
  async setFipeValue(
    db: DbExecutor,
    userId: string,
    id: string,
    value: { valueCents: number; valueDate: string; fipeReference: string },
  ): Promise<boolean> {
    const rows = await db
      .update(belongings)
      .set(value)
      .where(
        and(
          eq(belongings.userId, userId),
          eq(belongings.id, id),
          eq(belongings.valueSource, "fipe"),
        ),
      )
      .returning({ id: belongings.id });
    return rows.length > 0;
  }
}
