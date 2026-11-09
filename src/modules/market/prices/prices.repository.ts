import { Injectable } from "@nestjs/common";
import { and, desc, eq, gte, inArray, isNotNull, lt, lte, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { assetPriceCache, foreignAssets, fxRates, investmentPositions, providerCreditUsage } =
  schema;

export type ForeignAssetRow = typeof foreignAssets.$inferSelect;
export type NewForeignAsset = Omit<typeof foreignAssets.$inferInsert, "createdAt" | "updatedAt">;
export type PriceCacheRow = typeof assetPriceCache.$inferSelect;
export type NewPriceCache = Omit<typeof assetPriceCache.$inferInsert, "createdAt" | "updatedAt">;
export type FxRateRow = typeof fxRates.$inferSelect;
export type NewFxRate = Omit<typeof fxRates.$inferInsert, "createdAt" | "updatedAt">;
export type FxKind = "close" | "spot";
export type CreditPeriod = "minute" | "day";

/**
 * SQL das tabelas globais de preços de fora, câmbio e créditos. Escrita só pela conexão de
 * serviço (`ServiceDatabase`); a API lê pelo mesmo caminho, sem usuário.
 */
@Injectable()
export class PricesRepository {
  async findForeignAsset(
    db: DbExecutor,
    symbol: string,
    micCode: string,
  ): Promise<ForeignAssetRow | null> {
    const [row] = await db
      .select()
      .from(foreignAssets)
      .where(and(eq(foreignAssets.symbol, symbol), eq(foreignAssets.micCode, micCode)));
    return row ?? null;
  }

  async upsertForeignAssets(db: DbExecutor, rows: NewForeignAsset[]): Promise<void> {
    if (rows.length === 0) return;
    await db
      .insert(foreignAssets)
      .values(rows)
      .onConflictDoUpdate({
        target: [foreignAssets.symbol, foreignAssets.micCode],
        set: {
          name: sql`excluded.name`,
          instrumentType: sql`excluded.instrument_type`,
          currency: sql`excluded.currency`,
          exchange: sql`excluded.exchange`,
          lastSyncedAt: sql`excluded.last_synced_at`,
        },
      });
  }

  /**
   * Pares (ticker, bolsa) distintos das posições de fora do Brasil (worker, conexão de serviço).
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

  /** Preços em cache dos pares (símbolo, MIC) pedidos. */
  async findCachedPrices(
    db: DbExecutor,
    keys: Array<{ symbol: string; micCode: string }>,
  ): Promise<PriceCacheRow[]> {
    if (keys.length === 0) return [];
    const symbols = [...new Set(keys.map((key) => key.symbol))];
    const rows = await db
      .select()
      .from(assetPriceCache)
      .where(inArray(assetPriceCache.symbol, symbols));
    const wanted = new Set(keys.map((key) => `${key.symbol}@${key.micCode}`));
    return rows.filter((row) => wanted.has(`${row.symbol}@${row.micCode}`));
  }

  /** Grava o preço. Idempotente: a mesma resposta gravada duas vezes deixa a mesma linha. */
  async upsertCachedPrice(db: DbExecutor, row: NewPriceCache): Promise<void> {
    await db
      .insert(assetPriceCache)
      .values(row)
      .onConflictDoUpdate({
        target: [assetPriceCache.symbol, assetPriceCache.micCode],
        set: {
          currency: row.currency,
          price: row.price ?? null,
          previousClose: row.previousClose ?? null,
          changePct: row.changePct ?? null,
          asOf: row.asOf ?? null,
          source: row.source,
          delayed: row.delayed,
          fetchedAt: row.fetchedAt,
        },
      });
  }

  /** Câmbio mais recente do tipo, até o dia (inclusive) e não antes de `notBefore`. */
  async latestFxRate(
    db: DbExecutor,
    pair: string,
    kind: FxKind,
    range: { onOrBefore?: string; notBefore?: string } = {},
  ): Promise<FxRateRow | null> {
    const [row] = await db
      .select()
      .from(fxRates)
      .where(
        and(
          eq(fxRates.pair, pair),
          eq(fxRates.kind, kind),
          range.onOrBefore ? lte(fxRates.rateDate, range.onOrBefore) : undefined,
          range.notBefore ? gte(fxRates.rateDate, range.notBefore) : undefined,
        ),
      )
      .orderBy(desc(fxRates.rateDate))
      .limit(1);
    return row ?? null;
  }

  async upsertFxRates(db: DbExecutor, rows: NewFxRate[]): Promise<void> {
    if (rows.length === 0) return;
    await db
      .insert(fxRates)
      .values(rows)
      .onConflictDoUpdate({
        target: [fxRates.pair, fxRates.rateDate, fxRates.kind],
        set: {
          rate: sql`excluded.rate`,
          quotedAt: sql`excluded.quoted_at`,
          source: sql`excluded.source`,
          fetchedAt: sql`excluded.fetched_at`,
        },
      });
  }

  /**
   * Soma `credits` na janela se o total não passar de `max`. Devolve `false` sem mudar nada
   * quando passaria (atômico: duas chamadas ao mesmo tempo não estouram o teto).
   */
  async reserveCredits(
    db: DbExecutor,
    window: { provider: string; period: CreditPeriod; periodStart: Date },
    credits: number,
    max: number,
  ): Promise<boolean> {
    if (credits > max) return false;
    const rows = await db
      .insert(providerCreditUsage)
      .values({ ...window, credits })
      .onConflictDoUpdate({
        target: [
          providerCreditUsage.provider,
          providerCreditUsage.period,
          providerCreditUsage.periodStart,
        ],
        set: { credits: sql`${providerCreditUsage.credits} + ${credits}` },
        setWhere: sql`${providerCreditUsage.credits} + ${credits} <= ${max}`,
      })
      .returning({ credits: providerCreditUsage.credits });
    return rows.length > 0;
  }

  /** Marca a janela como cheia (a fonte respondeu 429: o uso real passou do que contamos). */
  async exhaustCredits(
    db: DbExecutor,
    window: { provider: string; period: CreditPeriod; periodStart: Date },
    max: number,
  ): Promise<void> {
    await db
      .insert(providerCreditUsage)
      .values({ ...window, credits: max })
      .onConflictDoUpdate({
        target: [
          providerCreditUsage.provider,
          providerCreditUsage.period,
          providerCreditUsage.periodStart,
        ],
        set: { credits: sql`greatest(${providerCreditUsage.credits}, ${max})` },
      });
  }

  async creditsUsed(
    db: DbExecutor,
    window: { provider: string; period: CreditPeriod; periodStart: Date },
  ): Promise<number> {
    const [row] = await db
      .select({ credits: providerCreditUsage.credits })
      .from(providerCreditUsage)
      .where(
        and(
          eq(providerCreditUsage.provider, window.provider),
          eq(providerCreditUsage.period, window.period),
          eq(providerCreditUsage.periodStart, window.periodStart),
        ),
      );
    return row?.credits ?? 0;
  }

  /** Apaga as janelas que começaram antes de `before`. Devolve quantas. */
  async purgeCredits(db: DbExecutor, before: Date): Promise<number> {
    const rows = await db
      .delete(providerCreditUsage)
      .where(lt(providerCreditUsage.periodStart, before))
      .returning({ provider: providerCreditUsage.provider });
    return rows.length;
  }
}
