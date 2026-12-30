import { z } from "zod";
import { billingPeriodSchema, subscriptionStatusSchema } from "../subscriptions.schema";
import { moneyValueSchema, monthLabelsSchema } from "./formatted.schema";

const subscriptionItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  detail: z.string().describe('"Streaming · Banco Dev crédito"'),
  nextChargeLabel: z.string().describe('"Próxima cobrança em 08 nov"'),
  amount: moneyValueSchema,
  periodLabel: z.string().describe('"por mês" ou "por ano"'),
  priceIncreaseLabel: z.string().nullable().describe('"Subiu de R$ 39,90"'),
});
export type SubscriptionItem = z.output<typeof subscriptionItemSchema>;

/** `GET /v1/screens/subscriptions`: as ativas, o resumo, o mês de cobranças e a dica. */
export const subscriptionsScreenResponseSchema = z.object({
  items: z.array(subscriptionItemSchema).describe("Da próxima cobrança para a mais distante"),
  stats: z.object({
    activeCount: z.number().int(),
    monthlyTotal: moneyValueSchema,
    yearlyTotal: moneyValueSchema,
    average: moneyValueSchema.describe("Por assinatura, no mês"),
  }),
  calendar: z.object({
    month: monthLabelsSchema,
    dayCount: z.number().int(),
    days: z
      .array(z.object({ day: z.number().int(), description: z.string() }))
      .describe('Dias com cobrança; description: "8 de novembro: Netflix, Spotify"'),
    note: z.string(),
  }),
  tip: z
    .object({
      text: z.string(),
      subscriptionId: z.uuid().nullable().describe("A do maior aumento; null: simular um corte"),
    })
    .nullable(),
});
export type SubscriptionsScreenResponse = z.output<typeof subscriptionsScreenResponseSchema>;

const calendarChargeSchema = z.object({
  subscriptionId: z.uuid(),
  name: z.string(),
  position: z.number().int().describe("Ordem da assinatura na lista, para a cor não mudar de mês"),
  amount: moneyValueSchema,
  detail: z.string().describe('"08/11 · próxima cobrança"'),
});

const calendarMonthSchema = z.object({
  month: z.string().describe("YYYY-MM"),
  name: z.string().describe('"Novembro"'),
  title: z.string().describe('"Novembro de 2026"'),
  dayCount: z.number().int(),
  firstWeekday: z.number().int().min(0).max(6).describe("Dia da semana do dia 1 (0 = domingo)"),
  summary: z.string().describe('"5 assinaturas · R$ 154,90"'),
  note: z.string().describe("Quando as cobranças caem no mês"),
  days: z.array(
    z.object({
      day: z.number().int(),
      description: z.string(),
      charges: z.array(calendarChargeSchema),
    }),
  ),
});
export type SubscriptionCalendarMonth = z.output<typeof calendarMonthSchema>;

/** `GET /v1/screens/subscriptions/calendar`: do mês atual aos 11 seguintes. */
export const subscriptionCalendarScreenResponseSchema = z.object({
  todayNote: z.string(),
  months: z.array(calendarMonthSchema),
});
export type SubscriptionCalendarScreenResponse = z.output<
  typeof subscriptionCalendarScreenResponseSchema
>;

const priceIncreaseSchema = z.object({
  label: z.string().describe('"Subiu R$ 5,00"'),
  previous: moneyValueSchema,
  current: moneyValueSchema,
  periodLabel: z.string(),
  percentLabel: z.string(),
  since: z.string().describe('"08/11/2026"'),
  yearlyNote: z.string(),
});

/** `GET /v1/screens/subscriptions/:id`: valores, histórico de cobranças e como cancelar. */
export const subscriptionDetailScreenResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  detail: z.string(),
  accountLabel: z.string(),
  scheduleLabel: z.string().nullable().describe('"todo dia 8" ou "todo ano em 8 de nov"'),
  period: billingPeriodSchema,
  status: subscriptionStatusSchema,
  amount: moneyValueSchema,
  nextChargeLabel: z.string().describe('"08/11/2026"; "—" sem data prevista'),
  yearlyTotal: moneyValueSchema,
  yearlyNote: z.string(),
  priceIncrease: priceIncreaseSchema.nullable(),
  history: z.object({
    summary: z.string().describe('"Últimos 6 meses · R$ 239,40"'),
    description: z.string().describe("O gráfico em palavras, para leitores de tela"),
    forecastNote: z.string().nullable(),
    bars: z.array(
      z.object({
        label: z.string(),
        amount: moneyValueSchema.describe("Texto sem o símbolo da moeda"),
        isForecast: z.boolean(),
      }),
    ),
    recentCharges: z.array(z.object({ dateLabel: z.string(), amount: moneyValueSchema })),
  }),
  cancelSteps: z.array(z.string()),
  tip: z.string(),
});
export type SubscriptionDetailScreenResponse = z.output<
  typeof subscriptionDetailScreenResponseSchema
>;
