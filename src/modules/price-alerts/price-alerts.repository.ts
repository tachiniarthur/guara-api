import { Injectable } from "@nestjs/common";
import { and, desc, eq, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { priceAlerts } = schema;

export type PriceAlertRow = typeof priceAlerts.$inferSelect;
export interface NewPriceAlert {
  symbol: string;
  direction: string;
  targetPriceCents: number;
}

/**
 * SQL dos alertas. No HTTP, todo método recebe o executor do `withUser()` e filtra por
 * `userId`; os de worker (sem RLS) dizem isso no nome e filtram na mão.
 */
@Injectable()
export class PriceAlertsRepository {
  list(db: DbExecutor, userId: string, status?: string): Promise<PriceAlertRow[]> {
    return db
      .select()
      .from(priceAlerts)
      .where(
        and(
          eq(priceAlerts.userId, userId),
          status === undefined ? undefined : eq(priceAlerts.status, status),
        ),
      )
      .orderBy(desc(priceAlerts.createdAt), desc(priceAlerts.id));
  }

  async find(db: DbExecutor, userId: string, id: string): Promise<PriceAlertRow | null> {
    const [row] = await db
      .select()
      .from(priceAlerts)
      .where(and(eq(priceAlerts.userId, userId), eq(priceAlerts.id, id)));
    return row ?? null;
  }

  async lock(db: DbExecutor, userId: string, id: string): Promise<PriceAlertRow | null> {
    const [row] = await db
      .select()
      .from(priceAlerts)
      .where(and(eq(priceAlerts.userId, userId), eq(priceAlerts.id, id)))
      .for("update");
    return row ?? null;
  }

  async countActive(db: DbExecutor, userId: string): Promise<number> {
    const [row] = await db
      .select({ count: sql<string>`count(*)` })
      .from(priceAlerts)
      .where(and(eq(priceAlerts.userId, userId), eq(priceAlerts.status, "active")));
    return Number(row?.count ?? 0);
  }

  /**
   * Serializa as criações do mesmo usuário até o fim da transação (o limite do plano é
   * conferido por contagem). Lock de transação: seguro com o pooler em modo transação.
   */
  async lockUserAlerts(db: DbExecutor, userId: string): Promise<void> {
    await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`price-alerts:${userId}`}))`);
  }

  async insert(db: DbExecutor, userId: string, values: NewPriceAlert): Promise<PriceAlertRow> {
    const [row] = await db
      .insert(priceAlerts)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  async update(
    db: DbExecutor,
    userId: string,
    id: string,
    patch: Partial<NewPriceAlert>,
  ): Promise<PriceAlertRow | null> {
    const [row] = await db
      .update(priceAlerts)
      .set(patch)
      .where(
        and(
          eq(priceAlerts.userId, userId),
          eq(priceAlerts.id, id),
          eq(priceAlerts.status, "active"),
        ),
      )
      .returning();
    return row ?? null;
  }

  async remove(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(priceAlerts)
      .where(and(eq(priceAlerts.userId, userId), eq(priceAlerts.id, id)))
      .returning({ id: priceAlerts.id });
    return rows.length > 0;
  }

  /** Worker: tickers com alerta ativo (fonte do `refresh-quotes`). */
  async listActiveSymbols(db: DbExecutor): Promise<string[]> {
    const rows = await db
      .selectDistinct({ symbol: priceAlerts.symbol })
      .from(priceAlerts)
      .where(eq(priceAlerts.status, "active"));
    return rows.map((row) => row.symbol);
  }

  /** Worker: alertas ativos cuja condição o preço satisfaz. */
  listTriggerable(db: DbExecutor, symbol: string, priceCents: number): Promise<PriceAlertRow[]> {
    return db
      .select()
      .from(priceAlerts)
      .where(
        and(
          eq(priceAlerts.symbol, symbol),
          eq(priceAlerts.status, "active"),
          sql`((${priceAlerts.direction} = 'buy' and ${priceAlerts.targetPriceCents} >= ${priceCents})
            or (${priceAlerts.direction} = 'sell' and ${priceAlerts.targetPriceCents} <= ${priceCents}))`,
        ),
      );
  }

  /**
   * Worker: muda `active` → `triggered`. Só uma chamada concorrente ganha (o `WHERE status`
   * protege); as outras recebem `null` e não notificam.
   */
  async markTriggered(
    db: DbExecutor,
    userId: string,
    id: string,
    priceCents: number,
    at: Date,
  ): Promise<PriceAlertRow | null> {
    const [row] = await db
      .update(priceAlerts)
      .set({ status: "triggered", triggeredAt: at, triggeredPriceCents: priceCents })
      .where(
        and(
          eq(priceAlerts.userId, userId),
          eq(priceAlerts.id, id),
          eq(priceAlerts.status, "active"),
        ),
      )
      .returning();
    return row ?? null;
  }
}
