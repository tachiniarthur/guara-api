import { Injectable } from "@nestjs/common";
import { and, asc, eq, ilike, inArray, lt, or, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";
import type { BrapiCatalogEntry } from "@/integrations";
import type { AssetType } from "@/shared/schemas";
import type { ReferenceRate, ReferenceRateSeries } from "@/shared/simulations";

const { assetCatalog, referenceRates } = schema;

export type AssetRow = typeof assetCatalog.$inferSelect;

const UPSERT_CHUNK = 500;

/** Escapa `%`, `_` e `\` para usar texto do usuário dentro de um padrão LIKE. */
const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * SQL do catálogo de ativos (tabela global). Leitura pelo `withUser()` (policy de leitura para
 * `guara_api`); escrita só pelo worker, com a conexão de serviço.
 */
@Injectable()
export class MarketRepository {
  /** Busca por ticker (exato, depois prefixo) ou por trecho do nome. Só ativos ativos. */
  search(
    db: DbExecutor,
    query: { q: string; type?: AssetType; limit: number },
  ): Promise<AssetRow[]> {
    const symbol = query.q.toUpperCase();
    const prefix = `${escapeLike(symbol)}%`;
    const contains = `%${escapeLike(query.q)}%`;
    return db
      .select()
      .from(assetCatalog)
      .where(
        and(
          eq(assetCatalog.isActive, true),
          query.type ? eq(assetCatalog.assetType, query.type) : undefined,
          or(
            ilike(assetCatalog.symbol, prefix),
            ilike(assetCatalog.name, contains),
            ilike(assetCatalog.longName, contains),
          ),
        ),
      )
      .orderBy(
        sql`case when ${assetCatalog.symbol} = ${symbol} then 0
                 when ${assetCatalog.symbol} ilike ${prefix} then 1
                 else 2 end`,
        asc(assetCatalog.symbol),
      )
      .limit(query.limit);
  }

  findBySymbols(db: DbExecutor, symbols: string[]): Promise<AssetRow[]> {
    if (symbols.length === 0) return Promise.resolve([]);
    return db.select().from(assetCatalog).where(inArray(assetCatalog.symbol, symbols));
  }

  async countActive(db: DbExecutor): Promise<number> {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(assetCatalog)
      .where(eq(assetCatalog.isActive, true));
    return row?.count ?? 0;
  }

  async upsertCatalog(db: DbExecutor, entries: BrapiCatalogEntry[], syncedAt: Date): Promise<void> {
    for (let i = 0; i < entries.length; i += UPSERT_CHUNK) {
      const rows = entries.slice(i, i + UPSERT_CHUNK).map((entry) => ({
        ...entry,
        lastSyncedAt: syncedAt,
      }));
      await db
        .insert(assetCatalog)
        .values(rows)
        .onConflictDoUpdate({
          target: assetCatalog.symbol,
          set: {
            name: sql`excluded.name`,
            longName: sql`excluded.long_name`,
            assetType: sql`excluded.asset_type`,
            sector: sql`excluded.sector`,
            logoUrl: sql`excluded.logo_url`,
            currency: sql`excluded.currency`,
            isActive: sql`excluded.is_active`,
            lastSyncedAt: sql`excluded.last_synced_at`,
          },
        });
    }
  }

  /** Marca como inativo quem não veio na sincronização de `syncedAt`. Devolve quantos. */
  async deactivateMissing(db: DbExecutor, syncedAt: Date): Promise<number> {
    const rows = await db
      .update(assetCatalog)
      .set({ isActive: false })
      .where(and(eq(assetCatalog.isActive, true), lt(assetCatalog.lastSyncedAt, syncedAt)))
      .returning({ symbol: assetCatalog.symbol });
    return rows.length;
  }

  /** Taxas de referência do Banco Central (CDI, Selic, IPCA), o último valor salvo de cada. */
  async listReferenceRates(db: DbExecutor): Promise<ReferenceRate[]> {
    const rows = await db.select().from(referenceRates);
    return rows.map((row) => ({
      series: row.series as ReferenceRateSeries,
      valuePct: row.valuePct,
      referenceDate: row.referenceDate,
      syncedAt: row.syncedAt,
    }));
  }

  async upsertReferenceRate(db: DbExecutor, rate: ReferenceRate): Promise<void> {
    await db
      .insert(referenceRates)
      .values(rate)
      .onConflictDoUpdate({
        target: referenceRates.series,
        set: {
          valuePct: rate.valuePct,
          referenceDate: rate.referenceDate,
          syncedAt: rate.syncedAt,
        },
      });
  }
}
