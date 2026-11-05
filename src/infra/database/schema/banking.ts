import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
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
    /**
     * Estado do Guará: `syncing` (criando ou atualizando), `pending_user` (esperando a pessoa
     * autorizar no banco ou responder MFA), `active`, `expiring`, `expired`, `revoked`, `error`.
     */
    status: text("status").notNull().default("active"),
    /** Status do item como o Malvo mandou (`UPDATED`, `LOGIN_IN_PROGRESS`…), para suporte. */
    providerStatus: text("provider_status"),
    /** Etapa da última execução no Malvo (`SUCCESS`, `USER_AUTHORIZATION_PENDING`…). */
    providerExecutionStatus: text("provider_execution_status"),
    consentExpiresAt: instant("consent_expires_at"),
    lastSyncedAt: instant("last_synced_at"),
    /** Próxima sincronização automática agendada no Malvo. */
    nextSyncAt: instant("next_sync_at"),
    ...timestamps,
  },
  (t) => [
    index("bank_connections_user_id_idx").on(t.userId),
    unique("bank_connections_provider_item_key").on(t.provider, t.providerItemId),
    check("bank_connections_provider_check", sql`${t.provider} in ('malvo', 'dev_seed')`),
    check(
      "bank_connections_status_check",
      sql`${t.status} in ('syncing', 'pending_user', 'active', 'expiring', 'expired', 'revoked', 'error')`,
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
    /** `checking`, `savings`, `credit_card`, `loan` (conta de empréstimo) ou `other`. */
    type: text("type").notNull(),
    /** Subtipo como o Malvo mandou (`CHECKING_ACCOUNT`, `CASH_ACCOUNT`…). */
    providerSubtype: text("provider_subtype"),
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
    /** Só cartão: limite disponível. */
    availableCreditCents: cents("available_credit_cents"),
    /** Só cartão: pagamento mínimo da fatura aberta. */
    minimumPaymentCents: cents("minimum_payment_cents"),
    /** Só cartão: fechamento e vencimento da fatura aberta. */
    billClosesOn: day("bill_closes_on"),
    billDueOn: day("bill_due_on"),
    /** Só cartão: bandeira e nível como vieram ("MASTERCARD", "BLACK"). */
    cardBrand: text("card_brand"),
    cardLevel: text("card_level"),
    /** Conta: limite do cheque especial contratado. */
    overdraftLimitCents: cents("overdraft_limit_cents"),
    balanceUpdatedAt: instant("balance_updated_at"),
    ...timestamps,
  },
  (t) => [
    index("bank_accounts_user_id_idx").on(t.userId),
    unique("bank_accounts_connection_provider_account_key").on(t.connectionId, t.providerAccountId),
    check(
      "bank_accounts_type_check",
      sql`${t.type} in ('checking', 'savings', 'credit_card', 'loan', 'other')`,
    ),
    check(
      "bank_accounts_card_fields_check",
      sql`${t.type} = 'credit_card' or (${t.availableCreditCents} is null and ${t.minimumPaymentCents} is null and ${t.billClosesOn} is null and ${t.billDueOn} is null and ${t.cardBrand} is null and ${t.cardLevel} is null)`,
    ),
    check(
      "bank_accounts_card_amounts_check",
      sql`(${t.availableCreditCents} is null or ${t.availableCreditCents} >= 0) and (${t.minimumPaymentCents} is null or ${t.minimumPaymentCents} >= 0)`,
    ),
    check(
      "bank_accounts_overdraft_check",
      sql`${t.overdraftLimitCents} is null or (${t.type} <> 'credit_card' and ${t.overdraftLimitCents} >= 0)`,
    ),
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
 * Faturas de cartão de crédito (Malvo `GET /bills`). O total pode ser negativo (saldo a favor).
 * Encargos (juros, IOF, multa) somados em `finance_charges_cents`.
 */
export const cardBills = pgTable(
  "card_bills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    accountId: uuid("account_id")
      .notNull()
      .references((): AnyPgColumn => bankAccounts.id, { onDelete: "cascade" }),
    /** Id da fatura no provedor. */
    providerBillId: text("provider_bill_id").notNull(),
    dueOn: day("due_on").notNull(),
    totalCents: cents("total_cents").notNull(),
    minimumPaymentCents: cents("minimum_payment_cents"),
    currency: text("currency").notNull().default("BRL"),
    allowsInstallments: boolean("allows_installments"),
    financeChargesCents: cents("finance_charges_cents"),
    ...timestamps,
  },
  (t) => [
    index("card_bills_user_id_due_on_idx").on(t.userId, t.dueOn),
    unique("card_bills_account_provider_bill_key").on(t.accountId, t.providerBillId),
    check("card_bills_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "card_bills_amounts_check",
      sql`(${t.minimumPaymentCents} is null or ${t.minimumPaymentCents} >= 0) and (${t.financeChargesCents} is null or ${t.financeChargesCents} >= 0)`,
    ),
    ...ownerPolicies("card_bills", t.userId),
    ...ownedParentPolicies("card_bills", t.accountId, {
      table: "bank_accounts",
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
    /** Em reais (BRL). Em moeda estrangeira, o valor convertido que o banco informou. */
    amountCents: cents("amount_cents").notNull(),
    direction: text("direction").notNull(),
    kind: text("kind").notNull(),
    /** `posted` (lançado) ou `pending` (ainda pode mudar ou sumir no próximo sync). */
    status: text("status").notNull().default("posted"),
    /** Moeda e valor originais, só em compra em moeda estrangeira ("USD", 5800). */
    originalCurrency: text("original_currency"),
    originalAmountCents: cents("original_amount_cents"),
    /** Compra parcelada no cartão: parcela atual, total de parcelas, valor e dia da compra. */
    installmentNumber: smallint("installment_number"),
    installmentTotal: smallint("installment_total"),
    purchaseTotalCents: cents("purchase_total_cents"),
    purchasedOn: day("purchased_on"),
    /** Fatura do cartão em que o lançamento caiu. */
    billId: uuid("bill_id").references(() => cardBills.id, { onDelete: "set null" }),
    /** Código MCC do estabelecimento (cartão). */
    merchantMcc: integer("merchant_mcc"),
    /** Texto do extrato: dado sensível, nunca logar. */
    description: text("description").notNull(),
    merchantName: text("merchant_name"),
    /** Estabelecimento normalizado (`normalizeText`), para regras e detectores. */
    merchantKey: text("merchant_key"),
    categoryId: text("category_id").references(() => categories.id),
    categorySource: text("category_source"),
    /** Categoria que o provedor mandou, como veio. */
    providerCategory: text("provider_category"),
    /** Id da categoria no provedor (Malvo: 8 dígitos), chave de `provider_categories`. */
    providerCategoryId: text("provider_category_id"),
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
    index("transactions_bill_id_idx").on(t.billId),
    check("transactions_amount_check", sql`${t.amountCents} > 0`),
    check("transactions_direction_check", sql`${t.direction} in ('debit', 'credit')`),
    check("transactions_status_check", sql`${t.status} in ('posted', 'pending')`),
    check(
      "transactions_original_amount_check",
      sql`(${t.originalCurrency} is null) = (${t.originalAmountCents} is null) and (${t.originalCurrency} is null or (${t.originalCurrency} ~ '^[A-Z]{3}$' and ${t.originalAmountCents} > 0))`,
    ),
    check(
      "transactions_installments_check",
      sql`(${t.installmentNumber} is null) = (${t.installmentTotal} is null) and (${t.installmentTotal} is null or (${t.installmentNumber} between 1 and ${t.installmentTotal}))`,
    ),
    check(
      "transactions_purchase_total_check",
      sql`${t.purchaseTotalCents} is null or ${t.purchaseTotalCents} > 0`,
    ),
    check("transactions_merchant_mcc_check", sql`${t.merchantMcc} between 0 and 9999`),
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
export type CardBillRow = typeof cardBills.$inferSelect;
