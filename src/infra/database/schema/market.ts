import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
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
