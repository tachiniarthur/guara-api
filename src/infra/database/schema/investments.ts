import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import {
  createdAtOnly,
  ownedParentPolicies,
  ownerPolicies,
  timestamps,
  userIdColumn,
} from "./_shared";

const cents = (name: string) => bigint(name, { mode: "number" });
const day = (name: string) => date(name, { mode: "string" });

/**
 * Posições de investimento. Por enquanto só cadastro manual; `source`/`external_id` deixam o
 * modelo pronto para o Open Finance (Malvo), cuja regra de duplicidade fica para depois.
 *
 * Valor atual: com `symbol`, a cotação do catálogo; sem cotação, `manual_value_cents` com a
 * data informada pelo usuário. Instrumentos, classes e riscos válidos em `shared/portfolio`.
 */
export const investmentPositions = pgTable(
  "investment_positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    assetClass: text("asset_class").notNull(),
    instrumentType: text("instrument_type").notNull(),
    name: text("name").notNull(),
    symbol: text("symbol"),
    risk: text("risk").notNull(),
    quantity: numeric("quantity", { precision: 28, scale: 8 }).notNull(),
    averagePriceCents: cents("average_price_cents").notNull(),
    manualValueCents: cents("manual_value_cents"),
    manualValueDate: day("manual_value_date"),
    country: text("country"),
    source: text("source").notNull().default("manual"),
    externalId: text("external_id"),
    ...timestamps,
  },
  (t) => [
    index("investment_positions_user_id_idx").on(t.userId),
    index("investment_positions_symbol_idx")
      .on(t.symbol)
      .where(sql`${t.symbol} is not null`),
    unique("investment_positions_user_id_source_external_id_key").on(
      t.userId,
      t.source,
      t.externalId,
    ),
    check(
      "investment_positions_asset_class_check",
      sql`${t.assetClass} in ('fixed_income', 'equities', 'real_estate', 'alternatives')`,
    ),
    check(
      "investment_positions_instrument_type_check",
      sql`${t.instrumentType} in ('stock', 'unit', 'fii', 'etf', 'bdr', 'crypto', 'fund', 'cdb', 'lci_lca', 'treasury', 'debenture', 'savings', 'pension', 'other')`,
    ),
    check("investment_positions_risk_check", sql`${t.risk} in ('low', 'medium', 'high')`),
    check("investment_positions_source_check", sql`${t.source} in ('manual', 'malvo')`),
    check(
      "investment_positions_external_id_check",
      sql`(${t.source} = 'manual') = (${t.externalId} is null)`,
    ),
    check("investment_positions_quantity_check", sql`${t.quantity} >= 0`),
    check("investment_positions_average_price_check", sql`${t.averagePriceCents} >= 0`),
    check(
      "investment_positions_manual_value_check",
      sql`(${t.manualValueCents} is null) = (${t.manualValueDate} is null) and (${t.manualValueCents} is null or ${t.manualValueCents} >= 0)`,
    ),
    check("investment_positions_country_check", sql`${t.country} ~ '^[A-Z]{2}$'`),
    ...ownerPolicies("investment_positions", t.userId),
  ],
).enableRLS();

/**
 * Aportes e resgates de uma posição (evento: só inserção). O aporte do ano é a soma dos
 * aportes; corrigir a posição pelo PATCH não grava evento.
 */
export const investmentMovements = pgTable(
  "investment_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    positionId: uuid("position_id")
      .notNull()
      .references(() => investmentPositions.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    amountCents: cents("amount_cents").notNull(),
    quantity: numeric("quantity", { precision: 28, scale: 8 }),
    occurredOn: day("occurred_on").notNull(),
    ...createdAtOnly,
  },
  (t) => [
    index("investment_movements_user_id_occurred_on_idx").on(t.userId, t.occurredOn),
    index("investment_movements_position_id_idx").on(t.positionId),
    check("investment_movements_kind_check", sql`${t.kind} in ('contribution', 'redemption')`),
    check("investment_movements_amount_check", sql`${t.amountCents} > 0`),
    check("investment_movements_quantity_check", sql`${t.quantity} > 0`),
    ...ownerPolicies("investment_movements", t.userId),
    ...ownedParentPolicies("investment_movements", t.positionId, {
      table: "investment_positions",
      id: "id",
      userId: "user_id",
    }),
  ],
).enableRLS();

/**
 * Foto diária do patrimônio, gravada pelo job `snapshot-portfolio` (só inserção; `authenticated`
 * só lê). Base da evolução em 6 meses, 12 meses e tudo.
 */
export const portfolioSnapshots = pgTable(
  "portfolio_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    snapshotDate: day("snapshot_date").notNull(),
    investedValueCents: cents("invested_value_cents").notNull(),
    costCents: cents("cost_cents").notNull(),
    unvaluedPositions: integer("unvalued_positions").notNull(),
    belongingsNetCents: cents("belongings_net_cents").notNull(),
    totalCents: cents("total_cents").notNull(),
    ...createdAtOnly,
  },
  (t) => [
    unique("portfolio_snapshots_user_id_snapshot_date_key").on(t.userId, t.snapshotDate),
    ...ownerPolicies("portfolio_snapshots", t.userId),
  ],
).enableRLS();

/**
 * Bens: imóveis (valor e saldo devedor informados) e veículos (valor pela tabela FIPE, ou
 * informado quando o veículo não está na tabela). Entram no patrimônio total, nunca na
 * alocação do perfil.
 */
export const belongings = pgTable(
  "belongings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    valueCents: cents("value_cents").notNull(),
    valueDate: day("value_date").notNull(),
    valueSource: text("value_source").notNull(),
    debtCents: cents("debt_cents"),
    fipeVehicleType: text("fipe_vehicle_type"),
    fipeCode: text("fipe_code"),
    fipeYearCode: text("fipe_year_code"),
    fipeReference: text("fipe_reference"),
    ...timestamps,
  },
  (t) => [
    index("belongings_user_id_idx").on(t.userId),
    check("belongings_kind_check", sql`${t.kind} in ('real_estate', 'vehicle')`),
    check("belongings_value_source_check", sql`${t.valueSource} in ('manual', 'fipe')`),
    check("belongings_value_check", sql`${t.valueCents} >= 0`),
    check("belongings_debt_check", sql`${t.debtCents} >= 0`),
    check(
      "belongings_fipe_check",
      sql`(${t.valueSource} = 'fipe') = (${t.fipeCode} is not null and ${t.fipeYearCode} is not null and ${t.fipeVehicleType} is not null)`,
    ),
    check("belongings_fipe_kind_check", sql`${t.valueSource} = 'manual' or ${t.kind} = 'vehicle'`),
    check(
      "belongings_fipe_vehicle_type_check",
      sql`${t.fipeVehicleType} in ('cars', 'motorcycles', 'trucks')`,
    ),
    ...ownerPolicies("belongings", t.userId),
  ],
).enableRLS();

export type InvestmentPositionRow = typeof investmentPositions.$inferSelect;
export type InvestmentMovementRow = typeof investmentMovements.$inferSelect;
export type PortfolioSnapshotRow = typeof portfolioSnapshots.$inferSelect;
export type BelongingRow = typeof belongings.$inferSelect;
