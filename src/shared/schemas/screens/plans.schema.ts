import { z } from "zod";
import { BILLING_PERIODS, SELLABLE_PLAN_IDS } from "../../plans/catalog";
import { planIdSchema } from "../plans.schema";
import { moneyValueSchema } from "./formatted.schema";

const billingPeriodSchema = z.enum(BILLING_PERIODS);

const sellablePlanIdSchema = z.enum(SELLABLE_PLAN_IDS);

const planPriceSchema = z.object({
  perMonth: moneyValueSchema.describe("No anual, o total do ano dividido por 12"),
  chargeLabel: z.string().describe('"cobrado todo mês" ou "cobrado R$ 474,12 por ano"'),
  savingsLabel: z.string().nullable().describe('"Economize R$ 52,68"; null no mensal'),
  spokenLabel: z.string().describe("O preço por extenso, para leitores de tela"),
});

const planCardSchema = z.object({
  id: sellablePlanIdSchema,
  name: z.string(),
  pitch: z.string(),
  isCurrent: z.boolean(),
  isFeatured: z.boolean().describe("O plano em destaque na escolha"),
  banksLabel: z.string().describe('"4 bancos"'),
  questionsLabel: z.string().describe('"40 perguntas por mês ao Guará"'),
  highlights: z.array(z.string()).describe("O que o plano tem a mais que o anterior"),
  features: z
    .array(z.object({ label: z.string(), isIncluded: z.boolean() }))
    .describe("Todos os recursos, na mesma ordem em todos os planos"),
  downgradeNotice: z
    .object({ short: z.string(), long: z.string() })
    .nullable()
    .describe("O que a pessoa perde ao ir para este plano"),
  prices: z.object({ monthly: planPriceSchema, annual: planPriceSchema }),
});
export type PlanCard = z.output<typeof planCardSchema>;

/** `GET /v1/screens/plans`: os planos à venda, a comparação, o uso e a cobrança. */
export const plansScreenResponseSchema = z.object({
  subtitle: z.string().describe('"Você está no Plus: 4 bancos e 40 perguntas por mês"'),
  annualDiscountLabel: z.string().describe('"10% de desconto"'),
  current: z
    .object({
      planId: planIdSchema,
      planName: z.string(),
      billingPeriod: billingPeriodSchema,
      renewalLabel: z.string().describe('"Assinatura mensal · renova em 10/10/2026"'),
      nextChargeLabel: z.string().nullable().describe('"10/10"; null sem renovação marcada'),
      banks: z.object({ used: z.number().int(), limit: z.number().int(), label: z.string() }),
      questions: z.object({
        monthName: z.string(),
        label: z.string().describe('"12 de 40"'),
        usedPct: z.number(),
      }),
      billing: z.object({
        periodLabel: z.string().describe('"Mensal"'),
        priceLabel: z.string().describe('"R$ 43,90 por mês"'),
        otherPeriod: billingPeriodSchema,
        otherPeriodText: z.string().describe("Quanto custa no outro período"),
      }),
    })
    .nullable()
    .describe("null sem plano em vigor"),
  plans: z.array(planCardSchema),
  comparison: z.array(
    z.object({
      feature: z.string(),
      values: z.array(z.object({ planId: sellablePlanIdSchema, label: z.string() })),
    }),
  ),
});
export type PlansScreenResponse = z.output<typeof plansScreenResponseSchema>;
