import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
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

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/**
 * Ativos listados fora do Brasil (hoje, ações e ETFs dos EUA), tabela global. Ficam fora do
 * `asset_catalog` porque lá a chave é só o ticker, que colide entre mercados (ex.: `BTC` da NYSE
 * Arca e a cripto `BTC`). Entram quando alguém cadastra a posição (busca na Twelve Data).
 * `mic_code` é o da bolsa (ISO 10383): a Nasdaq fica XNAS, nunca o segmento (XNGS, XNMS).
 */
export const foreignAssets = pgTable(
  "foreign_assets",
  {
    symbol: text("symbol").notNull(),
    micCode: text("mic_code").notNull(),
    name: text("name").notNull(),
    instrumentType: text("instrument_type").notNull(),
    currency: text("currency").notNull(),
    exchange: text("exchange"),
    lastSyncedAt: instant("last_synced_at").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ name: "foreign_assets_pkey", columns: [t.symbol, t.micCode] }),
    check("foreign_assets_instrument_type_check", sql`${t.instrumentType} in ('stock', 'etf')`),
    check("foreign_assets_mic_code_check", sql`${t.micCode} ~ '^[A-Z0-9]{4}$'`),
    check("foreign_assets_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    globalReadPolicy("foreign_assets"),
  ],
).enableRLS();

export type ForeignAssetRow = typeof foreignAssets.$inferSelect;

/**
 * Último preço conhecido de cada ativo de fora (tabela global), na moeda do ativo. É o cache da
 * Twelve Data: a cota de créditos é pequena, então o preço fica no banco e sobrevive ao Redis.
 * `price` nulo = a fonte respondeu sem preço (não busca de novo antes de vencer).
 */
export const assetPriceCache = pgTable(
  "asset_price_cache",
  {
    symbol: text("symbol").notNull(),
    micCode: text("mic_code").notNull(),
    currency: text("currency").notNull(),
    price: numeric("price", { precision: 28, scale: 10 }),
    previousClose: numeric("previous_close", { precision: 28, scale: 10 }),
    changePct: numeric("change_pct", { precision: 12, scale: 2 }),
    /** Momento da última negociação, segundo a fonte. */
    asOf: instant("as_of"),
    source: text("source").notNull(),
    delayed: boolean("delayed").notNull(),
    fetchedAt: instant("fetched_at").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ name: "asset_price_cache_pkey", columns: [t.symbol, t.micCode] }),
    check("asset_price_cache_source_check", sql`${t.source} in ('twelve_data')`),
    check("asset_price_cache_price_check", sql`${t.price} > 0`),
    check("asset_price_cache_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    globalReadPolicy("asset_price_cache"),
  ],
).enableRLS();

export type AssetPriceCacheRow = typeof assetPriceCache.$inferSelect;

/**
 * Câmbio (tabela global): `close` é o fechamento PTAX do dia (série diária da Brapi), usado para
 * converter compras e aportes pela data; `spot` é a cotação do momento (`/v2/currency`), uma linha
 * por dia, usada no valor atual. Guarda o câmbio usado e a data dele.
 */
export const fxRates = pgTable(
  "fx_rates",
  {
    pair: text("pair").notNull(),
    rateDate: date("rate_date", { mode: "string" }).notNull(),
    kind: text("kind").notNull(),
    rate: numeric("rate", { precision: 18, scale: 8 }).notNull(),
    /** Momento da cotação na fonte (no `spot`); no `close`, o fim do dia. */
    quotedAt: instant("quoted_at"),
    source: text("source").notNull(),
    fetchedAt: instant("fetched_at").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ name: "fx_rates_pkey", columns: [t.pair, t.rateDate, t.kind] }),
    check("fx_rates_pair_check", sql`${t.pair} ~ '^[A-Z]{3}-[A-Z]{3}$'`),
    check("fx_rates_kind_check", sql`${t.kind} in ('close', 'spot')`),
    check("fx_rates_source_check", sql`${t.source} in ('brapi')`),
    check("fx_rates_rate_check", sql`${t.rate} > 0`),
    globalReadPolicy("fx_rates"),
  ],
).enableRLS();

export type FxRateRow = typeof fxRates.$inferSelect;

/**
 * Créditos gastos por provedor em cada janela (minuto e dia, em UTC), tabela global. A reserva é
 * atômica (`insert … on conflict … where credits + n <= teto`): a API e o worker dividem a cota
 * sem passar dela. Só a conexão de serviço escreve.
 */
export const providerCreditUsage = pgTable(
  "provider_credit_usage",
  {
    provider: text("provider").notNull(),
    period: text("period").notNull(),
    periodStart: instant("period_start").notNull(),
    credits: integer("credits").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({
      name: "provider_credit_usage_pkey",
      columns: [t.provider, t.period, t.periodStart],
    }),
    check("provider_credit_usage_period_check", sql`${t.period} in ('minute', 'day')`),
    check("provider_credit_usage_credits_check", sql`${t.credits} >= 0`),
    globalReadPolicy("provider_credit_usage"),
  ],
).enableRLS();
