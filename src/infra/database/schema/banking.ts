import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { ownedParentPolicies, ownerPolicies, timestamps, userIdColumn } from "./_shared";
import { categories } from "./categories";

const cents = (name: string) => bigint(name, { mode: "number" });
const day = (name: string) => date(name, { mode: "string" });
const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/**
 * Conexão de Open Finance (um consentimento numa instituição). Versão MÍNIMA do contrato C1: a
 * E01 completa (tokens cifrados, webhook, renovação). `provider = 'dev_seed'` é o banco falso do
 * seed de desenvolvimento.
 */
export const bankConnections = pgTable(
  "bank_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    provider: text("provider").notNull(),
    /** Id da conexão (item) no provedor. */
    providerItemId: text("provider_item_id").notNull(),
    institutionName: text("institution_name").notNull(),
    status: text("status").notNull().default("active"),
    consentExpiresAt: instant("consent_expires_at"),
    lastSyncedAt: instant("last_synced_at"),
    ...timestamps,
  },
  (t) => [
    index("bank_connections_user_id_idx").on(t.userId),
    unique("bank_connections_provider_item_key").on(t.provider, t.providerItemId),
    check("bank_connections_provider_check", sql`${t.provider} in ('malvo', 'dev_seed')`),
    check(
      "bank_connections_status_check",
      sql`${t.status} in ('active', 'expiring', 'expired', 'revoked', 'error')`,
    ),
    ...ownerPolicies("bank_connections", t.userId),
  ],
).enableRLS();

/** Conta ou cartão de uma conexão. */
export const bankAccounts = pgTable(
  "bank_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => bankConnections.id, { onDelete: "cascade" }),
    /** Id da conta no provedor. */
    providerAccountId: text("provider_account_id").notNull(),
    type: text("type").notNull(),
    /** Nome dado pela instituição ("Conta corrente"). */
    name: text("name").notNull(),
    institutionName: text("institution_name").notNull(),
    /** "•••• 1234"; nunca o número inteiro. */
    maskedNumber: text("masked_number"),
    currency: text("currency").notNull().default("BRL"),
    /** Conta: saldo disponível (negativo no cheque especial). Cartão: fatura aberta (a pagar). */
    balanceCents: cents("balance_cents"),
    /** Só cartão. */
    creditLimitCents: cents("credit_limit_cents"),
    balanceUpdatedAt: instant("balance_updated_at"),
    ...timestamps,
  },
  (t) => [
    index("bank_accounts_user_id_idx").on(t.userId),
    unique("bank_accounts_connection_provider_account_key").on(t.connectionId, t.providerAccountId),
    check("bank_accounts_type_check", sql`${t.type} in ('checking', 'savings', 'credit_card')`),
    check(
      "bank_accounts_credit_limit_check",
      sql`${t.creditLimitCents} is null or (${t.type} = 'credit_card' and ${t.creditLimitCents} >= 0)`,
    ),
    ...ownerPolicies("bank_accounts", t.userId),
    ...ownedParentPolicies("bank_accounts", t.connectionId, {
      table: "bank_connections",
      id: "id",
      userId: "user_id",
    }),
  ],
).enableRLS();

/**
 * Lançamentos de contas e cartões. Valor sempre positivo; o sentido vem de `direction`. O
 * `kind` diz a natureza (compra, transferência entre contas próprias, pagamento de fatura,
 * estorno, tarifa, receita, outro); totais de gasto e receita deixam de fora
 * `transfer_own` e `card_bill_payment` (`shared/spending`).
 */
export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "cascade" }),
    /** Id do lançamento no provedor: o sync de novo atualiza em vez de duplicar. */
    providerTransactionId: text("provider_transaction_id").notNull(),
    /** Dia do lançamento em São Paulo. */
    occurredOn: day("occurred_on").notNull(),
    /** Data e hora, quando o banco informa; `null` quando só há a data. */
    occurredAt: instant("occurred_at"),
    amountCents: cents("amount_cents").notNull(),
    direction: text("direction").notNull(),
    kind: text("kind").notNull(),
    /** Texto do extrato: dado sensível, nunca logar. */
    description: text("description").notNull(),
    merchantName: text("merchant_name"),
    /** Estabelecimento normalizado (`normalizeText`), para regras e detectores. */
    merchantKey: text("merchant_key"),
    categoryId: text("category_id").references(() => categories.id),
    categorySource: text("category_source"),
    /** Categoria que o provedor mandou, como veio. */
    providerCategory: text("provider_category"),
    /** Nota do usuário (E04). O sync nunca mexe. */
    note: text("note"),
    ...timestamps,
  },
  (t) => [
    unique("transactions_account_provider_transaction_key").on(
      t.accountId,
      t.providerTransactionId,
    ),
    index("transactions_user_id_occurred_on_idx").on(t.userId, t.occurredOn.desc(), t.id.desc()),
    index("transactions_user_id_category_id_occurred_on_idx").on(
      t.userId,
      t.categoryId,
      t.occurredOn,
    ),
    index("transactions_user_id_merchant_key_idx").on(t.userId, t.merchantKey),
    index("transactions_account_id_idx").on(t.accountId),
    index("transactions_category_id_idx").on(t.categoryId),
    check("transactions_amount_check", sql`${t.amountCents} > 0`),
    check("transactions_direction_check", sql`${t.direction} in ('debit', 'credit')`),
    check(
      "transactions_kind_check",
      sql`${t.kind} in ('purchase', 'transfer_own', 'card_bill_payment', 'refund', 'fee', 'income', 'other')`,
    ),
    check(
      "transactions_category_source_check",
      sql`${t.categorySource} in ('rule', 'provider', 'keyword', 'manual')`,
    ),
    check(
      "transactions_note_check",
      sql`${t.note} is null or char_length(${t.note}) between 1 and 500`,
    ),
    check(
      "transactions_category_pair_check",
      sql`(${t.categoryId} is null) = (${t.categorySource} is null)`,
    ),
    ...ownerPolicies("transactions", t.userId),
    ...ownedParentPolicies("transactions", t.accountId, {
      table: "bank_accounts",
      id: "id",
      userId: "user_id",
    }),
  ],
).enableRLS();

export type BankConnectionRow = typeof bankConnections.$inferSelect;
export type BankAccountRow = typeof bankAccounts.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;
