import { z } from "zod";
import { signedCentsSchema } from "../common.schema";
import { budgetProgressSchema } from "./budgets.schema";
import { moneyValueSchema, monthLabelsSchema, textPartSchema } from "./formatted.schema";

const paceSeriesSchema = z.object({
  label: z.string().describe('"Novembro"'),
  accumulatedCents: z
    .array(signedCentsSchema)
    .describe("Um por dia, arredondado para reais inteiros"),
});

/** Gasto acumulado do mês contra o anterior. */
const spendingPaceSchema = z.object({
  throughDay: z.number().int().describe("Hoje, ou o último dia num mês fechado"),
  current: paceSeriesSchema,
  previous: paceSeriesSchema.nullable().describe("null quando o plano não mostra o mês anterior"),
  description: z.string().describe("O gráfico em palavras, para leitores de tela"),
  footer: z.array(textPartSchema),
});
export type SpendingPace = z.output<typeof spendingPaceSchema>;

const monthlyTotalsSchema = z.object({
  months: z.array(
    z.object({ month: z.string(), label: z.string(), name: z.string(), spent: moneyValueSchema }),
  ),
  average: moneyValueSchema.nullable().describe("Média dos meses fechados; null sem nenhum"),
  averageLabel: z.string(),
  projected: moneyValueSchema.nullable().describe("null num mês fechado ou sem dado"),
  projectedLabel: z.string(),
  description: z.string(),
  footer: z.array(textPartSchema),
});
export type MonthlyTotals = z.output<typeof monthlyTotalsSchema>;

const weekdayAveragesSchema = z.object({
  days: z.array(z.object({ label: z.string(), name: z.string(), average: moneyValueSchema })),
  description: z.string(),
  footer: z.array(textPartSchema),
});
export type WeekdayAverages = z.output<typeof weekdayAveragesSchema>;

/** Gasto de uma categoria no mês, com a parte dela no total. */
export const categorySpendingSchema = z.object({
  categoryId: z.string(),
  name: z.string(),
  countLabel: z.string(),
  sharePct: z.number().int(),
  spent: moneyValueSchema,
});
export type CategorySpendingItem = z.output<typeof categorySpendingSchema>;

const spendingByCategorySchema = z.object({
  total: moneyValueSchema,
  items: z.array(categorySpendingSchema).describe("As de maior gasto"),
  other: z
    .object({ sharePct: z.number().int(), spent: moneyValueSchema })
    .describe("A soma do que não coube em `items`"),
});
export type SpendingByCategory = z.output<typeof spendingByCategorySchema>;

const ledgerEntrySchema = z.object({
  id: z.uuid(),
  description: z.string(),
  detail: z.string().describe('"Hoje, 08:40 · Banco Dev crédito · Padaria"'),
  shortDetail: z.string().describe('"Hoje, 08:40 · Banco Dev crédito"'),
  direction: z.enum(["debit", "credit"]),
  isUnusual: z.boolean(),
  amount: moneyValueSchema.describe("Negativo na saída; o texto leva o sinal"),
});
export type LedgerEntry = z.output<typeof ledgerEntrySchema>;

const monthForecastSchema = z.object({
  headline: moneyValueSchema.describe("A previsão, ou o total num mês fechado"),
  caption: z.string(),
  averageComparison: z
    .object({ label: z.string(), isAbove: z.boolean(), average: moneyValueSchema })
    .nullable(),
  elapsedPct: z.number().describe("Parte do mês que já passou"),
  elapsedLabel: z.string().describe('"Dia 5 de 30"'),
  progressLabel: z.string().describe('"Dia 5 de 30 · 17% da previsão já saiu"'),
  rows: z.array(z.object({ label: z.string(), value: z.string() })),
});
export type MonthForecast = z.output<typeof monthForecastSchema>;

/** `GET /v1/screens/spending`: Gastos no mês atual ou num anterior. */
export const spendingScreenResponseSchema = z.object({
  hasAccounts: z.boolean(),
  month: monthLabelsSchema,
  isClosed: z.boolean().describe("O mês já terminou: sem hoje nem previsão"),
  expenseCountLabel: z.string().describe('"12 gastos"'),
  bankCountLabel: z.string().describe('"2 bancos"'),
  banks: z.array(z.string()),
  pace: spendingPaceSchema,
  monthly: monthlyTotalsSchema,
  weekdays: weekdayAveragesSchema,
  categories: spendingByCategorySchema,
  recentTransactions: z.array(ledgerEntrySchema),
  budgets: z.array(budgetProgressSchema),
  forecast: monthForecastSchema,
});
export type SpendingScreenResponse = z.output<typeof spendingScreenResponseSchema>;
