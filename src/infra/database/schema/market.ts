import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { globalReadPolicy, timestamps } from "./_shared";

/**
 * Catálogo de ativos negociáveis (tabela global, sem `user_id`). O worker sincroniza com a lista
 * de tickers da Brapi uma vez por dia; quem some da lista fica com `is_active = false` em vez de
 * ser apagado, para não quebrar posições e alertas que apontam para ele.
 */
export const assetCatalog = pgTable(
  "asset_catalog",
  {
    symbol: text("symbol").primaryKey(),
    name: text("name").notNull(),
    longName: text("long_name"),
    assetType: text("asset_type").notNull(),
    sector: text("sector"),
    logoUrl: text("logo_url"),
    currency: text("currency").notNull().default("BRL"),
    isActive: boolean("is_active").notNull().default(true),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true, mode: "date" }).notNull(),
    ...timestamps,
  },
  (t) => [
    check(
      "asset_catalog_asset_type_check",
      sql`${t.assetType} in ('stock', 'unit', 'fii', 'etf', 'bdr', 'fund', 'index', 'crypto')`,
    ),
    index("asset_catalog_asset_type_idx").on(t.assetType),
    globalReadPolicy("asset_catalog"),
  ],
).enableRLS();

export type AssetCatalogEntry = typeof assetCatalog.$inferSelect;

/**
 * Último valor conhecido das taxas de referência (tabela global): CDI ao ano, meta da Selic e
 * IPCA de 12 meses, em %. O worker atualiza uma vez por dia pela Brapi (`/v2/macro`, só nos
 * planos Startup e Pro); se a fonte cair ou o plano não tiver macro, a linha fica com o último
 * valor e a data dele. São as premissas padrão do simulador.
 */
export const referenceRates = pgTable(
  "reference_rates",
  {
    series: text("series").primaryKey(),
    valuePct: numeric("value_pct", { precision: 12, scale: 6 }).notNull(),
    /** Data do dado na fonte (para o IPCA, o mês de referência). */
    referenceDate: date("reference_date", { mode: "string" }).notNull(),
    /** Última sincronização que deu certo. */
    syncedAt: timestamp("synced_at", { withTimezone: true, mode: "date" }).notNull(),
    ...timestamps,
  },
  (t) => [
    check("reference_rates_series_check", sql`${t.series} in ('cdi', 'selic_target', 'ipca_12m')`),
    globalReadPolicy("reference_rates"),
  ],
).enableRLS();

export type ReferenceRateRow = typeof referenceRates.$inferSelect;
