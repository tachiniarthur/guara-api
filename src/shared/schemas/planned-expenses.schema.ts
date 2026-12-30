import { z } from "zod";
import {
  categoryIdSchema,
  monthKeySchema,
  signedCentsSchema,
  spendingCentsSchema,
} from "./common.schema";

const name = z.string().trim().min(1).max(80);
const merchantKey = z.string().trim().min(1).max(200);

/**
 * Gasto futuro: um gasto fixo que a pessoa sabe que vem (parcela do carro até 2031, aluguel) ou
 * um recorrente dos lançamentos que ela aceitou. Entra só na projeção dos meses depois do atual.
 */
export const plannedExpenseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  amountCents: signedCentsSchema.describe("Por mês"),
  categoryId: z.string().nullable(),
  startMonth: monthKeySchema.describe("Primeiro mês (YYYY-MM)"),
  endMonth: monthKeySchema.nullable().describe("Último mês, inclusive (YYYY-MM); null = sem fim"),
  source: z
    .enum(["manual", "detected"])
    .describe("detected: veio de uma sugestão de gasto recorrente"),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type PlannedExpense = z.output<typeof plannedExpenseSchema>;

export const plannedExpenseListResponseSchema = z.object({
  data: z.array(plannedExpenseSchema),
});
export type PlannedExpenseListResponse = z.output<typeof plannedExpenseListResponseSchema>;

/** Body de `POST /v1/planned-expenses`. */
export const createPlannedExpenseRequestSchema = z
  .strictObject({
    name,
    amountCents: spendingCentsSchema,
    startMonth: monthKeySchema.optional().describe("Padrão: o mês seguinte ao atual"),
    endMonth: monthKeySchema.nullable().optional().describe("Padrão: sem fim"),
    categoryId: categoryIdSchema.nullable().optional(),
    merchantKey: merchantKey
      .optional()
      .describe("A `key` de uma sugestão (`GET .../suggestions`), quando veio de uma"),
  })
  .refine((body) => !body.endMonth || !body.startMonth || body.endMonth >= body.startMonth, {
    path: ["endMonth"],
    message: "O fim não pode ser antes do início.",
  });
export type CreatePlannedExpenseRequest = z.output<typeof createPlannedExpenseRequestSchema>;

/** Body de `PATCH /v1/planned-expenses/:id`. */
export const updatePlannedExpenseRequestSchema = z
  .strictObject({
    name: name.optional(),
    amountCents: spendingCentsSchema.optional(),
    startMonth: monthKeySchema.optional(),
    endMonth: monthKeySchema.nullable().optional(),
    categoryId: categoryIdSchema.nullable().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Informe ao menos um campo.",
  });
export type UpdatePlannedExpenseRequest = z.output<typeof updatePlannedExpenseRequestSchema>;

export const plannedExpenseIdParamSchema = z.object({ id: z.uuid() });

/** Gasto que se repetiu nos lançamentos e ainda não é assinatura nem gasto futuro. */
export const plannedExpenseSuggestionSchema = z.object({
  key: z.string().describe("Estabelecimento; vai no `merchantKey` ao aceitar ou dispensar"),
  name: z.string(),
  amountCents: signedCentsSchema.describe("Total do mês mais recente da sequência"),
  categoryId: z.string().nullable(),
  months: z
    .array(monthKeySchema)
    .describe("Meses seguidos com o gasto, do mais antigo ao mais novo"),
  lastChargeOn: z.iso.date(),
});
export type PlannedExpenseSuggestion = z.output<typeof plannedExpenseSuggestionSchema>;

export const plannedExpenseSuggestionListResponseSchema = z.object({
  data: z.array(plannedExpenseSuggestionSchema),
});
export type PlannedExpenseSuggestionListResponse = z.output<
  typeof plannedExpenseSuggestionListResponseSchema
>;

/** Body de `POST /v1/planned-expenses/suggestions/dismiss`: "não é um gasto fixo". */
export const dismissPlannedExpenseSuggestionRequestSchema = z.strictObject({
  merchantKey,
});
export type DismissPlannedExpenseSuggestionRequest = z.output<
  typeof dismissPlannedExpenseSuggestionRequestSchema
>;

export const PROJECTION_MAX_MONTHS = 60;

export const spendingProjectionQuerySchema = z.object({
  months: z.coerce
    .number()
    .int()
    .min(1)
    .max(PROJECTION_MAX_MONTHS)
    .default(12)
    .describe("Quantos meses depois do atual (padrão 12)"),
});
export type SpendingProjectionQuery = z.output<typeof spendingProjectionQuerySchema>;

export const projectionItemSchema = z.object({
  kind: z.enum(["subscription", "planned"]),
  id: z.uuid(),
  name: z.string(),
  categoryId: z.string().nullable(),
  amountCents: signedCentsSchema,
});

export const projectedMonthSchema = z.object({
  month: monthKeySchema,
  totalCents: signedCentsSchema,
  subscriptionsCents: signedCentsSchema,
  plannedCents: signedCentsSchema,
  items: z.array(projectionItemSchema).describe("Do maior para o menor"),
});

/**
 * `GET /v1/planned-expenses/projection`: gastos fixos previstos (assinaturas ativas e gastos
 * futuros) dos meses depois do atual. O mês atual nunca entra: ele mostra o que já foi gasto.
 */
export const spendingProjectionResponseSchema = z.object({
  currentMonth: monthKeySchema,
  months: z.array(projectedMonthSchema),
});
export type SpendingProjectionResponse = z.output<typeof spendingProjectionResponseSchema>;
