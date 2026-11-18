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
  timestamp,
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
 * Posições de investimento: cadastro manual ou Open Finance (`source = 'malvo'`).
 *
 * Valor atual: com `symbol`, a cotação do catálogo; sem cotação, o valor de mercado que a
 * instituição informou (`market_value_cents`, Open Finance) ou `manual_value_cents` com a data
 * informada pelo usuário. Instrumentos, classes e riscos válidos em `shared/portfolio`.
 *
 * Renda fixa do Open Finance vem sem quantidade: entra como 1 unidade ao custo aplicado
 * (`quantity = 1`, `average_price_cents = cost_cents`), e o valor vem de `market_value_cents`.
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
    /** Valor de mercado (saldo líquido) informado pela instituição e o dia dele. */
    marketValueCents: cents("market_value_cents"),
    marketValueOn: day("market_value_on"),
    /** Custo total aplicado, exato (o preço médio em centavos arredonda cotas com muitas casas). */
    costCents: cents("cost_cents"),
    /** Valor da cota ou unidade como veio, com até 10 casas (fundos e cripto abaixo de 1 centavo). */
    unitPrice: numeric("unit_price", { precision: 28, scale: 10 }),
    /** Renda fixa: taxa em % (110 = 110% do CDI) sobre `rate_index`, ou taxa prefixada ao ano. */
    ratePct: numeric("rate_pct", { precision: 12, scale: 6 }),
    rateIndex: text("rate_index"),
    fixedAnnualRatePct: numeric("fixed_annual_rate_pct", { precision: 12, scale: 6 }),
    issuer: text("issuer"),
    issuedOn: day("issued_on"),
    purchasedOn: day("purchased_on"),
    /** Vencimento (renda fixa). */
    maturesOn: day("matures_on"),
    /** Tipo e subtipo como o Malvo mandou (`FIXED_INCOME`/`CDB`). */
    providerType: text("provider_type"),
    providerSubtype: text("provider_subtype"),
    country: text("country"),
    /**
     * Ativo listado fora do Brasil: bolsa (MIC ISO 10383, ex.: XNAS, ARCX) e moeda dele. Nulo e
     * BRL para tudo que é do Brasil. O preço médio em reais (`average_price_cents`) é o em US$ ×
     * dólar do dia da compra; o em US$ fica em `original_average_price`.
     */
    micCode: text("mic_code"),
    currency: text("currency").notNull().default("BRL"),
    originalAveragePrice: numeric("original_average_price", { precision: 28, scale: 10 }),
    source: text("source").notNull().default("manual"),
    externalId: text("external_id"),
    /**
     * Cadastro manual que a pessoa disse ser outro investimento, e não o mesmo que chegou pelo
     * Open Finance: o aviso de duplicidade para de aparecer para ele.
     */
    keptSeparateAt: timestamp("kept_separate_at", { withTimezone: true, mode: "date" }),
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
    check(
      "investment_positions_kept_separate_check",
      sql`${t.keptSeparateAt} is null or ${t.source} = 'manual'`,
    ),
    check("investment_positions_quantity_check", sql`${t.quantity} >= 0`),
    check("investment_positions_average_price_check", sql`${t.averagePriceCents} >= 0`),
    check(
      "investment_positions_manual_value_check",
      sql`(${t.manualValueCents} is null) = (${t.manualValueDate} is null) and (${t.manualValueCents} is null or ${t.manualValueCents} >= 0)`,
    ),
    check("investment_positions_country_check", sql`${t.country} ~ '^[A-Z]{2}$'`),
    check(
      "investment_positions_market_value_check",
      sql`(${t.marketValueCents} is null) = (${t.marketValueOn} is null) and (${t.marketValueCents} is null or ${t.marketValueCents} >= 0)`,
    ),
    check(
      "investment_positions_cost_check",
      sql`(${t.costCents} is null or ${t.costCents} >= 0) and (${t.unitPrice} is null or ${t.unitPrice} >= 0)`,
    ),
    // Código ISO 4217. A regra "do Brasil = BRL, de fora = moeda do ativo" fica no service.
    check("investment_positions_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "investment_positions_foreign_check",
      sql`(${t.micCode} is null) = (${t.originalAveragePrice} is null) and (${t.originalAveragePrice} is null or ${t.originalAveragePrice} >= 0) and (${t.micCode} is null or ${t.micCode} ~ '^[A-Z0-9]{4}$')`,
    ),
    check(
      "investment_positions_rate_index_check",
      sql`${t.rateIndex} in ('cdi', 'selic', 'ipca', 'igpm', 'prefixed', 'other')`,
    ),
    ...ownerPolicies("investment_positions", t.userId),
  ],
).enableRLS();

/**
 * Movimentações de uma posição (evento: só inserção): aporte, resgate e, do Open Finance,
 * amortização, juros creditados, imposto retido e portabilidade. O aporte do ano é a soma dos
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
    /** Id da movimentação no provedor (só Open Finance): o sync não duplica. */
    externalId: text("external_id"),
    ...createdAtOnly,
  },
  (t) => [
    index("investment_movements_user_id_occurred_on_idx").on(t.userId, t.occurredOn),
    index("investment_movements_position_id_idx").on(t.positionId),
    unique("investment_movements_position_external_id_key").on(t.positionId, t.externalId),
    check(
      "investment_movements_kind_check",
      sql`${t.kind} in ('contribution', 'redemption', 'amortization', 'interest', 'tax', 'transfer')`,
    ),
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
 * Foto diária do patrimônio, gravada pelo job `snapshot-portfolio` (só inserção; a API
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
 * Bens: imóveis e veículos, sempre pelo valor que a pessoa informa (sem tabela de preços, decisão
 * de 05/11/2026), com o saldo devedor quando financiados. Entram no patrimônio total, nunca na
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
    debtCents: cents("debt_cents"),
    ...timestamps,
  },
  (t) => [
    index("belongings_user_id_idx").on(t.userId),
    check("belongings_kind_check", sql`${t.kind} in ('real_estate', 'vehicle')`),
    check("belongings_value_check", sql`${t.valueCents} >= 0`),
    check("belongings_debt_check", sql`${t.debtCents} >= 0`),
    ...ownerPolicies("belongings", t.userId),
  ],
).enableRLS();

export type InvestmentPositionRow = typeof investmentPositions.$inferSelect;
export type InvestmentMovementRow = typeof investmentMovements.$inferSelect;
export type PortfolioSnapshotRow = typeof portfolioSnapshots.$inferSelect;
export type BelongingRow = typeof belongings.$inferSelect;
