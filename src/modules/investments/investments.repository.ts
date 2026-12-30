import { Injectable } from "@nestjs/common";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { type DbExecutor, lockUserResource, schema } from "@/infra/database";

const { investmentPositions, investmentMovements, portfolioSnapshots } = schema;

export type PositionRow = typeof investmentPositions.$inferSelect;

/**
 * Campos que o Open Finance preenche: vazios numa posição cadastrada à mão (menos a data da compra,
 * que o cadastro de ativo dos EUA pede).
 */
export const NO_PROVIDER_DETAILS = {
  marketValueCents: null,
  marketValueOn: null,
  costCents: null,
  unitPrice: null,
  ratePct: null,
  rateIndex: null,
  fixedAnnualRatePct: null,
  issuer: null,
  issuedOn: null,
  purchasedOn: null,
  maturesOn: null,
  providerType: null,
  providerSubtype: null,
} satisfies Partial<PositionRow>;

export type NewPosition = Omit<
  typeof investmentPositions.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;
export type PositionPatch = Partial<NewPosition>;
export type MovementRow = typeof investmentMovements.$inferSelect;
export type NewMovement = Omit<
  typeof investmentMovements.$inferInsert,
  "id" | "userId" | "createdAt"
>;
export type SnapshotRow = typeof portfolioSnapshots.$inferSelect;
export type NewSnapshot = Omit<typeof portfolioSnapshots.$inferInsert, "id" | "createdAt">;

/**
 * SQL da carteira. Todo método recebe o executor (do `withUser()` no HTTP, do `ServiceDatabase`
 * no worker) e filtra por `userId` explicitamente, além do RLS.
 */
@Injectable()
export class InvestmentsRepository {
  listPositions(db: DbExecutor, userId: string): Promise<PositionRow[]> {
    return db
      .select()
      .from(investmentPositions)
      .where(eq(investmentPositions.userId, userId))
      .orderBy(asc(investmentPositions.createdAt), asc(investmentPositions.id));
  }

  async listExistingIds(db: DbExecutor, userId: string, ids: string[]): Promise<string[]> {
    const rows = await db
      .select({ id: investmentPositions.id })
      .from(investmentPositions)
      .where(and(eq(investmentPositions.userId, userId), inArray(investmentPositions.id, ids)));
    return rows.map((row) => row.id);
  }

  /** Serializa os cadastros do mesmo usuário (o teto de posições é conferido por contagem). */
  lockUserPositions(db: DbExecutor, userId: string): Promise<void> {
    return lockUserResource(db, "investment-positions", userId);
  }

  countPositions(db: DbExecutor, userId: string): Promise<number> {
    return db.$count(investmentPositions, eq(investmentPositions.userId, userId));
  }

  async findPosition(db: DbExecutor, userId: string, id: string): Promise<PositionRow | null> {
    const [row] = await db
      .select()
      .from(investmentPositions)
      .where(and(eq(investmentPositions.userId, userId), eq(investmentPositions.id, id)))
      .limit(1);
    return row ?? null;
  }

  /** Trava a posição até o fim da transação (movimentações concorrentes não se perdem). */
  async lockPosition(db: DbExecutor, userId: string, id: string): Promise<PositionRow | null> {
    const [row] = await db
      .select()
      .from(investmentPositions)
      .where(and(eq(investmentPositions.userId, userId), eq(investmentPositions.id, id)))
      .for("update");
    return row ?? null;
  }

  async insertPosition(db: DbExecutor, userId: string, values: NewPosition): Promise<PositionRow> {
    const [row] = await db
      .insert(investmentPositions)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  async updatePosition(
    db: DbExecutor,
    userId: string,
    id: string,
    patch: PositionPatch,
  ): Promise<PositionRow | null> {
    const [row] = await db
      .update(investmentPositions)
      .set(patch)
      .where(and(eq(investmentPositions.userId, userId), eq(investmentPositions.id, id)))
      .returning();
    return row ?? null;
  }

  async deletePosition(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(investmentPositions)
      .where(and(eq(investmentPositions.userId, userId), eq(investmentPositions.id, id)))
      .returning({ id: investmentPositions.id });
    return rows.length > 0;
  }

  async insertMovement(db: DbExecutor, userId: string, values: NewMovement): Promise<MovementRow> {
    const [row] = await db
      .insert(investmentMovements)
      .values({ ...values, userId })
      .returning();
    return row!;
  }

  /** Movimentações entre `from` e `to` (inclusive), em ordem de data. */
  listMovements(
    db: DbExecutor,
    userId: string,
    from: string | null,
    to: string,
  ): Promise<MovementRow[]> {
    return db
      .select()
      .from(investmentMovements)
      .where(
        and(
          eq(investmentMovements.userId, userId),
          from === null ? undefined : gte(investmentMovements.occurredOn, from),
          lte(investmentMovements.occurredOn, to),
        ),
      )
      .orderBy(asc(investmentMovements.occurredOn), asc(investmentMovements.createdAt));
  }

  /** Soma de aportes e resgates no intervalo, por tipo. */
  async sumMovements(
    db: DbExecutor,
    userId: string,
    from: string,
    to: string,
  ): Promise<{ contributionCents: number; redemptionCents: number }> {
    const [row] = await db
      .select({
        contribution: sql<string>`coalesce(sum(${investmentMovements.amountCents}) filter (where ${investmentMovements.kind} = 'contribution'), 0)`,
        redemption: sql<string>`coalesce(sum(${investmentMovements.amountCents}) filter (where ${investmentMovements.kind} = 'redemption'), 0)`,
      })
      .from(investmentMovements)
      .where(
        and(
          eq(investmentMovements.userId, userId),
          gte(investmentMovements.occurredOn, from),
          lte(investmentMovements.occurredOn, to),
        ),
      );
    return {
      contributionCents: Number(row?.contribution ?? 0),
      redemptionCents: Number(row?.redemption ?? 0),
    };
  }

  /** Fotos diárias a partir de `from` (ou todas), em ordem de data. */
  listSnapshots(db: DbExecutor, userId: string, from: string | null): Promise<SnapshotRow[]> {
    return db
      .select()
      .from(portfolioSnapshots)
      .where(
        and(
          eq(portfolioSnapshots.userId, userId),
          from === null ? undefined : gte(portfolioSnapshots.snapshotDate, from),
        ),
      )
      .orderBy(asc(portfolioSnapshots.snapshotDate));
  }

  /** A última foto antes de `before` (exclusive), sem passar de `from` para trás. */
  async findLastSnapshotBefore(
    db: DbExecutor,
    userId: string,
    { from, before }: { from: string; before: string },
  ): Promise<SnapshotRow | null> {
    const [row] = await db
      .select()
      .from(portfolioSnapshots)
      .where(
        and(
          eq(portfolioSnapshots.userId, userId),
          gte(portfolioSnapshots.snapshotDate, from),
          lt(portfolioSnapshots.snapshotDate, before),
        ),
      )
      .orderBy(desc(portfolioSnapshots.snapshotDate))
      .limit(1);
    return row ?? null;
  }

  /** Grava a foto do dia; se já existe, mantém a primeira (tabela só de inserção). */
  async insertSnapshot(db: DbExecutor, values: NewSnapshot): Promise<boolean> {
    const rows = await db
      .insert(portfolioSnapshots)
      .values(values)
      .onConflictDoNothing({ target: [portfolioSnapshots.userId, portfolioSnapshots.snapshotDate] })
      .returning({ id: portfolioSnapshots.id });
    return rows.length > 0;
  }

  /** Worker: usuários com ao menos uma posição, em páginas por id. */
  async listUsersWithPositions(
    db: DbExecutor,
    afterUserId: string | null,
    limit: number,
  ): Promise<string[]> {
    const rows = await db
      .selectDistinct({ userId: investmentPositions.userId })
      .from(investmentPositions)
      .where(afterUserId === null ? undefined : sql`${investmentPositions.userId} > ${afterUserId}`)
      .orderBy(asc(investmentPositions.userId))
      .limit(limit);
    return rows.map((row) => row.userId);
  }

  /**
   * Worker: pares (ticker, bolsa) distintos das posições de fora do Brasil (fonte do `refresh-foreign-quotes`).
   * `userIds` limita aos usuários liberados (licença `dev`); `null` = todos.
   */
  async listHeldForeignListings(
    db: DbExecutor,
    userIds: string[] | null,
  ): Promise<Array<{ symbol: string; micCode: string }>> {
    if (userIds !== null && userIds.length === 0) return [];
    const rows = await db
      .selectDistinct({ symbol: investmentPositions.symbol, micCode: investmentPositions.micCode })
      .from(investmentPositions)
      .where(
        and(
          isNotNull(investmentPositions.micCode),
          isNotNull(investmentPositions.symbol),
          userIds === null ? undefined : inArray(investmentPositions.userId, userIds),
        ),
      );
    return rows.flatMap((row) =>
      row.symbol && row.micCode ? [{ symbol: row.symbol, micCode: row.micCode }] : [],
    );
  }

  /** Worker: tickers da B3 de todas as posições (para o `refresh-quotes`). */
  async listTrackedSymbols(db: DbExecutor): Promise<string[]> {
    const rows = await db
      .selectDistinct({ symbol: investmentPositions.symbol })
      .from(investmentPositions)
      .where(and(isNotNull(investmentPositions.symbol), isNull(investmentPositions.micCode)));
    return rows.flatMap((row) => (row.symbol ? [row.symbol] : []));
  }
}
