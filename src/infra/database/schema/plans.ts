import { sql } from "drizzle-orm";
import { check, date, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { createdAtOnly, ownerPolicies, timestamps, userIdColumn } from "./_shared";

/**
 * Assinatura do plano (E18): uma por usuário. Sem linha, ou com o período vencido, o usuário
 * não tem plano. Gravada pelo seed de dev e, no ambiente de teste, pela rota `POST /v1/me/plan`
 * (`ALLOW_PLAN_SELF_SERVICE`); depois, pelo pagamento. O papel da API não apaga.
 */
export const planSubscriptions = pgTable(
  "plan_subscriptions",
  {
    userId: userIdColumn().primaryKey(),
    planId: text("plan_id").notNull(),
    /** `canceled`: não renova, mas vale até `current_period_end`. */
    status: text("status").notNull(),
    /** De onde veio a assinatura. */
    source: text("source").notNull(),
    /** Fim do período pago (próxima renovação); `null` = sem vencimento (só `manual` e `dev`). */
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true, mode: "date" }),
    /** Período de cobrança: `monthly` ou `annual` (10% de desconto). */
    billingPeriod: text("billing_period").notNull().default("monthly"),
    /**
     * Troca de período pedida e ainda não aplicada: vale a partir da próxima renovação (na loja,
     * o período em curso já foi pago). `null` = sem troca.
     */
    pendingBillingPeriod: text("pending_billing_period"),
    /** Quando a assinatura atual começou. */
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    /** Quando deixa de valer, se foi cancelada (o acesso vai até aqui); `null` = sem fim marcado. */
    endsAt: timestamp("ends_at", { withTimezone: true, mode: "date" }),
    ...timestamps,
  },
  (t) => [
    check("plan_subscriptions_plan_check", sql`${t.planId} in ('basic', 'plus', 'pro', 'private')`),
    check("plan_subscriptions_status_check", sql`${t.status} in ('active', 'canceled')`),
    check(
      "plan_subscriptions_billing_period_check",
      sql`${t.billingPeriod} in ('monthly', 'annual')`,
    ),
    check(
      "plan_subscriptions_pending_billing_period_check",
      sql`${t.pendingBillingPeriod} is null or ${t.pendingBillingPeriod} in ('monthly', 'annual')`,
    ),
    check(
      "plan_subscriptions_source_check",
      sql`${t.source} in ('app_store', 'google_play', 'manual', 'dev')`,
    ),
    check(
      "plan_subscriptions_period_check",
      sql`${t.currentPeriodEnd} is not null or (${t.status} = 'active' and ${t.source} in ('manual', 'dev'))`,
    ),
    ...ownerPolicies("plan_subscriptions", t.userId),
  ],
).enableRLS();

/**
 * Assistentes especializados escolhidos pelo usuário (só inserção e exclusão: trocar a escolha
 * apaga e insere de novo). A Capivara não entra: atende sempre.
 */
export const planAssistants = pgTable(
  "plan_assistants",
  {
    userId: userIdColumn(),
    assistant: text("assistant").notNull(),
    ...createdAtOnly,
  },
  (t) => [
    primaryKey({ name: "plan_assistants_pkey", columns: [t.userId, t.assistant] }),
    check(
      "plan_assistants_assistant_check",
      sql`${t.assistant} in ('capivara', 'pacu', 'caramelo', 'onca', 'tamandua', 'quero_quero')`,
    ),
    ...ownerPolicies("plan_assistants", t.userId),
  ],
).enableRLS();

/** Contadores mensais do plano (perguntas ao chat, simulações). Recomeçam no dia 1. */
export const planUsage = pgTable(
  "plan_usage",
  {
    userId: userIdColumn(),
    /** Primeiro dia do mês (São Paulo). */
    month: date("month", { mode: "string" }).notNull(),
    counter: text("counter").notNull(),
    used: integer("used").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ name: "plan_usage_pkey", columns: [t.userId, t.month, t.counter] }),
    check("plan_usage_counter_check", sql`${t.counter} in ('ai_questions', 'simulation_runs')`),
    check("plan_usage_used_check", sql`${t.used} >= 0`),
    check("plan_usage_month_check", sql`extract(day from ${t.month}) = 1`),
    ...ownerPolicies("plan_usage", t.userId),
  ],
).enableRLS();

export type PlanSubscriptionRow = typeof planSubscriptions.$inferSelect;
