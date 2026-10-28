import { z } from "zod";
import { SPECIALIST_IDS } from "../ai/assistants";
import { BILLING_PERIODS, PLAN_IDS, SUPPORT_CHANNELS } from "../plans/catalog";

const limit = (what: string) => z.number().int().nullable().describe(`${what}; null = sem limite`);

export const planLimitsSchema = z.object({
  bankConnections: z.number().int().describe("Conexões com bancos pela Malvo"),
  specialists: limit("Assistentes especializados à escolha, além da Capivara"),
  aiQuestionsPerMonth: z.number().int().describe("Perguntas ao chat no mês (recomeça no dia 1)"),
  budgets: limit("Tetos de gasto"),
  priceAlerts: limit("Alertas de preço ativos"),
  historyMonths: limit("Meses de lançamentos visíveis, contando o atual"),
  fullReports: z.boolean().describe("false: relatório de gastos só do mês atual"),
  exports: z.boolean().describe("Exportação em PDF e CSV (a cópia completa dos dados vale sempre)"),
  simulationRunsPerMonth: limit("Simulações calculadas no mês"),
  goals: z.boolean().describe("Metas e salvar simulações"),
  assetPage: z.boolean().describe("Página do ativo"),
});

const cents = (what: string) => z.number().int().describe(`${what}, em centavos`);

/** As duas formas de pagar o plano (o anual com o desconto). */
export const planPricingSchema = z.object({
  monthly: z.object({ priceCents: cents("Preço do mês") }),
  annual: z.object({
    totalCents: cents("Total cobrado no ano"),
    perMonthCents: cents("Total do ano dividido por 12"),
    savingsCents: cents("Economia no ano contra 12 mensais"),
    discountPercent: z.number().int().describe("Desconto do anual, em pontos percentuais"),
  }),
});

export const planSchema = z.object({
  id: z.enum(PLAN_IDS),
  name: z.string(),
  monthlyPriceCents: z.number().int().nullable().describe("null = sob consulta"),
  annualPriceCents: z.number().int().nullable().describe("Total do anual; null = sob consulta"),
  pricing: planPricingSchema.nullable().describe("null = sob consulta"),
  support: z.array(z.enum(SUPPORT_CHANNELS)),
  limits: planLimitsSchema,
});
export type Plan = z.output<typeof planSchema>;

/** Resposta de `GET /v1/plans`: os planos que podem ser assinados, do mais barato ao mais caro. */
export const planListResponseSchema = z.object({ data: z.array(planSchema) });
export type PlanListResponse = z.output<typeof planListResponseSchema>;

const usageSchema = z.object({ used: z.number().int(), limit: limit("Limite do mês") });

/** Resposta de `GET /v1/me/plan`. Sem plano em vigor, `plan` e o resto vêm null. */
export const myPlanResponseSchema = z.object({
  plan: planSchema.nullable(),
  subscription: z
    .object({
      status: z.enum(["active", "canceled"]).describe("canceled: não renova, vale até o fim"),
      billingPeriod: z.enum(BILLING_PERIODS).describe("Período contratado"),
      pendingBillingPeriod: z
        .enum(BILLING_PERIODS)
        .nullable()
        .describe("Troca de período que vale na próxima renovação; null = sem troca"),
      startedAt: z.iso.datetime().describe("Início da assinatura atual"),
      currentPeriodEnd: z.iso
        .datetime()
        .nullable()
        .describe("Próxima renovação; null = sem vencimento"),
      endsAt: z.iso.datetime().nullable().describe("Fim do acesso, se cancelada; null = sem fim"),
    })
    .nullable(),
  usage: z
    .object({
      month: z.string().describe("YYYY-MM (São Paulo)"),
      aiQuestions: usageSchema,
      simulationRuns: usageSchema,
    })
    .nullable(),
  assistants: z
    .object({
      chosen: z.array(z.enum(SPECIALIST_IDS)).describe("Escolhidos, na ordem da escolha"),
      active: z
        .array(z.enum(SPECIALIST_IDS))
        .describe("Os que atendem agora (os primeiros escolhidos, até o limite do plano)"),
      limit: limit("Quantos o plano permite"),
    })
    .nullable(),
});
export type MyPlanResponse = z.output<typeof myPlanResponseSchema>;

/** Body de `POST /v1/me/plan` (ambiente de teste): um dos planos à venda. */
export const activatePlanRequestSchema = z.strictObject({
  planId: z.enum(["basic", "plus", "pro"]),
  billingPeriod: z
    .enum(BILLING_PERIODS)
    .default("monthly")
    .describe("Mensal ou anual (10% de desconto); sem o campo, mensal"),
});
export type ActivatePlanRequest = z.output<typeof activatePlanRequestSchema>;

/** Body de `PUT /v1/me/plan/assistants`: a escolha inteira, na ordem de preferência. */
export const chooseAssistantsRequestSchema = z.strictObject({
  assistants: z.array(z.enum(SPECIALIST_IDS)).max(SPECIALIST_IDS.length),
});
export type ChooseAssistantsRequest = z.output<typeof chooseAssistantsRequestSchema>;

/** Body de `PUT /v1/me/plan/billing-period`: trocar entre mensal e anual. */
export const changeBillingPeriodRequestSchema = z.strictObject({
  billingPeriod: z.enum(BILLING_PERIODS),
});
export type ChangeBillingPeriodRequest = z.output<typeof changeBillingPeriodRequestSchema>;
