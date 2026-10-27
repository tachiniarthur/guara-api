import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { ownedParentPolicies, ownerPolicies, timestamps, userIdColumn } from "./_shared";
import { bankAccounts } from "./banking";
import { categories } from "./categories";

const cents = (name: string) => bigint(name, { mode: "number" });
const day = (name: string) => date(name, { mode: "string" });

/**
 * Assinaturas recorrentes (E07): detectadas nos lançamentos (mesmo estabelecimento, valor
 * parecido, intervalo mensal ou anual) ou cadastradas à mão. `ignored` = o usuário disse que não
 * é assinatura (nunca volta a ser detectada); `stopped` = sem cobrança em 2 períodos.
 */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    /** Estabelecimento normalizado; chave da detecção (uma por usuário). */
    merchantKey: text("merchant_key").notNull(),
    /** Nome detectado (ou o do cadastro manual). */
    name: text("name").notNull(),
    /** Nome que o usuário deu; vence o detectado. */
    customName: text("custom_name"),
    categoryId: text("category_id").references(() => categories.id),
    accountId: uuid("account_id").references(() => bankAccounts.id, { onDelete: "set null" }),
    period: text("period").notNull(),
    averageAmountCents: cents("average_amount_cents").notNull(),
    lastAmountCents: cents("last_amount_cents").notNull(),
    lastChargeOn: day("last_charge_on"),
    nextChargeOn: day("next_charge_on"),
    /** Aumento acima de 10%: valor anterior e a primeira cobrança com o novo. */
    previousAmountCents: cents("previous_amount_cents"),
    priceChangedOn: day("price_changed_on"),
    status: text("status").notNull().default("active"),
    source: text("source").notNull(),
    /** O usuário confirmou que é assinatura. */
    confirmed: boolean("confirmed").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    unique("subscriptions_user_merchant_key").on(t.userId, t.merchantKey),
    index("subscriptions_user_id_status_idx").on(t.userId, t.status),
    index("subscriptions_category_id_idx").on(t.categoryId),
    index("subscriptions_account_id_idx").on(t.accountId),
    check("subscriptions_period_check", sql`${t.period} in ('monthly', 'yearly')`),
    check("subscriptions_status_check", sql`${t.status} in ('active', 'ignored', 'stopped')`),
    check("subscriptions_source_check", sql`${t.source} in ('detected', 'manual')`),
    check(
      "subscriptions_amount_check",
      sql`${t.averageAmountCents} > 0 and ${t.lastAmountCents} > 0`,
    ),
    check(
      "subscriptions_price_change_check",
      sql`(${t.previousAmountCents} is null) = (${t.priceChangedOn} is null)`,
    ),
    check(
      "subscriptions_name_check",
      sql`char_length(${t.name}) between 1 and 80 and (${t.customName} is null or char_length(${t.customName}) between 1 and 80)`,
    ),
    ...ownerPolicies("subscriptions", t.userId),
    ...ownedParentPolicies("subscriptions", t.accountId, {
      table: "bank_accounts",
      id: "id",
      userId: "user_id",
      nullable: true,
    }),
  ],
).enableRLS();

export type SubscriptionRow = typeof subscriptions.$inferSelect;
