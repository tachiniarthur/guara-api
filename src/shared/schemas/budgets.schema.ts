import { z } from "zod";
import {
  monthKeySchema,
  percentSchema,
  signedCentsSchema,
  spendingCentsSchema,
} from "./common.schema";

export const budgetSchema = z.object({
  id: z.uuid(),
  categoryId: z.string().nullable().describe("null = teto total do mês"),
  limitCents: signedCentsSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Budget = z.output<typeof budgetSchema>;

export const budgetListResponseSchema = z.object({ data: z.array(budgetSchema) });
export type BudgetListResponse = z.output<typeof budgetListResponseSchema>;

/** Body de `POST /v1/budgets`. Categoria de cima (soma as subcategorias) ou `null` (total). */
export const createBudgetRequestSchema = z.strictObject({
  categoryId: z
    .string()
    .regex(/^[a-z][a-z_]*$/)
    .nullable(),
  limitCents: spendingCentsSchema,
});
export type CreateBudgetRequest = z.output<typeof createBudgetRequestSchema>;

export const updateBudgetRequestSchema = z.strictObject({ limitCents: spendingCentsSchema });
export type UpdateBudgetRequest = z.output<typeof updateBudgetRequestSchema>;

export const budgetIdParamSchema = z.object({ id: z.uuid() });

export const budgetSummaryQuerySchema = z.object({
  month: monthKeySchema.optional().describe("Padrão: o mês atual (São Paulo)"),
});
export type BudgetSummaryQuery = z.output<typeof budgetSummaryQuerySchema>;

export const budgetStatusSchema = z
  .enum(["ok", "attention", "exceeded"])
  .describe("ok abaixo de 80%; attention de 80%; exceeded de 100%");

/** `GET /v1/budgets/summary`: cada teto no mês. Sem conta conectada, gasto `null`. */
export const budgetSummaryResponseSchema = z.object({
  month: monthKeySchema,
  hasAccounts: z.boolean(),
  items: z.array(
    z.object({
      budget: budgetSchema,
      categoryName: z.string().nullable(),
      spentCents: signedCentsSchema.nullable(),
      remainingCents: signedCentsSchema.nullable().describe("Pode ser negativo depois do teto"),
      usedPct: percentSchema.nullable(),
      projectedCents: signedCentsSchema.nullable().describe("Projeção linear até o fim do mês"),
      status: budgetStatusSchema.nullable(),
      noticesSent: z.array(z.number().int()).describe("Faixas já avisadas no mês (80, 100)"),
    }),
  ),
});
export type BudgetSummaryResponse = z.output<typeof budgetSummaryResponseSchema>;
