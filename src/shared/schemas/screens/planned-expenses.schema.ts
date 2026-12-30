import { z } from "zod";
import { moneyValueSchema, monthLabelsSchema } from "./formatted.schema";

const monthKeySchema = z.string().describe("YYYY-MM");

const plannedExpenseItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  amount: moneyValueSchema.describe("Por mês"),
  periodLabel: z.string().describe('"dez 2026 → jun 2031"'),
  startMonth: monthKeySchema,
  endMonth: monthKeySchema.nullable(),
  isDetected: z.boolean().describe("Veio de uma sugestão de gasto recorrente"),
});

/** `GET /v1/screens/planned-expenses`: os gastos futuros cadastrados. */
export const plannedExpensesScreenResponseSchema = z.object({
  summary: z
    .string()
    .nullable()
    .describe('"2 gastos · R$ 1.900,00 por mês enquanto todos valem"; só os que não acabaram'),
  items: z.array(plannedExpenseItemSchema),
});
export type PlannedExpensesScreenResponse = z.output<typeof plannedExpensesScreenResponseSchema>;

/** `GET /v1/screens/planned-expenses/suggestions`: o que se repete no extrato. */
export const plannedExpenseSuggestionsScreenResponseSchema = z.object({
  items: z
    .array(
      z.object({
        key: z.string().describe("Vai no `merchantKey` ao aceitar ou dispensar"),
        name: z.string(),
        amount: moneyValueSchema,
        streakLabel: z.string().describe('"4 meses seguidos"'),
        monthsLabel: z.string().describe('Os três mais recentes: "setembro, outubro e novembro"'),
      }),
    )
    .describe("Do maior valor para o menor"),
});
export type PlannedExpenseSuggestionsScreenResponse = z.output<
  typeof plannedExpenseSuggestionsScreenResponseSchema
>;

const projectedMonthScreenSchema = z.object({
  month: monthKeySchema,
  labels: monthLabelsSchema,
  total: moneyValueSchema,
  subscriptions: moneyValueSchema,
  planned: moneyValueSchema,
  items: z
    .array(
      z.object({
        kind: z.enum(["subscription", "planned"]),
        id: z.uuid(),
        name: z.string(),
        kindLabel: z.string().describe('"Assinatura" ou "Gasto futuro"'),
        amount: moneyValueSchema,
      }),
    )
    .describe("Do maior para o menor"),
});

/**
 * `GET /v1/screens/planned-expenses/projection`: os gastos fixos previstos dos 12 meses depois do
 * atual e quantos gastos futuros há cadastrados.
 */
export const spendingProjectionScreenResponseSchema = z.object({
  plannedCount: z.number().int(),
  months: z.array(projectedMonthScreenSchema),
});
export type SpendingProjectionScreenResponse = z.output<
  typeof spendingProjectionScreenResponseSchema
>;
