import { Injectable } from "@nestjs/common";
import { and, desc, eq, getTableColumns, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { type DbExecutor, lockUserResource, schema } from "@/infra/database";

const { priceAlerts } = schema;

export type PriceAlertRow = typeof priceAlerts.$inferSelect;
/** Preço atual de um ativo, em centavos da moeda dele (`micCode` nulo = B3). */
export interface ListingPrice {
  symbol: string;
  micCode: string | null;
  priceCents: number;
}

export interface NewPriceAlert {
  symbol: string;
  /** Bolsa de fora (ex.: XNAS); `null` = B3. */
  micCode?: string | null;
  /** Moeda do alvo; padrão BRL. */
  currency?: string;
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

  /** Serializa as criações do mesmo usuário (o limite do plano é conferido por contagem). */
  lockUserAlerts(db: DbExecutor, userId: string): Promise<void> {
    return lockUserResource(db, "price-alerts", userId);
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

  /** Worker: tickers da B3 com alerta ativo (fonte do `refresh-quotes`). */
  async listActiveSymbols(db: DbExecutor): Promise<string[]> {
    const rows = await db
      .selectDistinct({ symbol: priceAlerts.symbol })
      .from(priceAlerts)
      .where(and(eq(priceAlerts.status, "active"), isNull(priceAlerts.micCode)));
    return rows.map((row) => row.symbol);
  }

  /**
   * Worker: pares (ticker, bolsa) de fora com alerta ativo (fonte do `refresh-foreign-quotes`).
   * `userIds` limita aos usuários liberados pela licença dos dados; `null` = todos.
   */
  async listActiveForeignListings(
    db: DbExecutor,
    userIds: string[] | null,
  ): Promise<Array<{ symbol: string; micCode: string }>> {
    if (userIds !== null && userIds.length === 0) return [];
    const rows = await db
      .selectDistinct({ symbol: priceAlerts.symbol, micCode: priceAlerts.micCode })
      .from(priceAlerts)
      .where(
        and(
          eq(priceAlerts.status, "active"),
          isNotNull(priceAlerts.micCode),
          userIds === null ? undefined : inArray(priceAlerts.userId, userIds),
        ),
      );
    return rows.flatMap((row) =>
      row.micCode ? [{ symbol: row.symbol, micCode: row.micCode }] : [],
    );
  }

  /**
   * Worker: alertas ativos cuja condição algum dos preços satisfaz (em centavos da moeda do
   * ativo). `userIds` limita aos liberados pela licença; `null` = todos.
   */
  listTriggerable(
    db: DbExecutor,
    prices: ListingPrice[],
    userIds: string[] | null,
  ): Promise<PriceAlertRow[]> {
    if (prices.length === 0 || userIds?.length === 0) return Promise.resolve([]);
    const current = sql`jsonb_to_recordset(${JSON.stringify(prices)}::jsonb)
      as current("symbol" text, "micCode" text, "priceCents" bigint)`;
    return db
      .select(getTableColumns(priceAlerts))
      .from(priceAlerts)
      .innerJoin(
        current,
        sql`current."symbol" = ${priceAlerts.symbol}
          and current."micCode" is not distinct from ${priceAlerts.micCode}`,
      )
      .where(
        and(
          eq(priceAlerts.status, "active"),
          userIds === null ? undefined : inArray(priceAlerts.userId, userIds),
          sql`((${priceAlerts.direction} = 'buy' and ${priceAlerts.targetPriceCents} >= current."priceCents")
            or (${priceAlerts.direction} = 'sell' and ${priceAlerts.targetPriceCents} <= current."priceCents"))`,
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
