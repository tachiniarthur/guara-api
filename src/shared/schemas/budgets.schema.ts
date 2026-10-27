import { z } from "zod";
import { percentSchema } from "./investor-profile.schema";

const cents = z.number().int();
const limit = z.number().int().min(1).max(100_000_000_00);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "no formato YYYY-MM");

export const budgetSchema = z.object({
  id: z.uuid(),
  categoryId: z.string().nullable().describe("null = teto total do mês"),
  limitCents: cents,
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
  limitCents: limit,
});
export type CreateBudgetRequest = z.output<typeof createBudgetRequestSchema>;

export const updateBudgetRequestSchema = z.strictObject({ limitCents: limit });
export type UpdateBudgetRequest = z.output<typeof updateBudgetRequestSchema>;

export const budgetIdParamSchema = z.object({ id: z.uuid() });

export const budgetSummaryQuerySchema = z.object({
  month: month.optional().describe("Padrão: o mês atual (São Paulo)"),
});
export type BudgetSummaryQuery = z.output<typeof budgetSummaryQuerySchema>;

export const budgetStatusSchema = z
  .enum(["ok", "attention", "exceeded"])
  .describe("ok abaixo de 80%; attention de 80%; exceeded de 100%");

/** `GET /v1/budgets/summary`: cada teto no mês. Sem conta conectada, gasto `null`. */
export const budgetSummaryResponseSchema = z.object({
  month,
  hasAccounts: z.boolean(),
  items: z.array(
    z.object({
      budget: budgetSchema,
      categoryName: z.string().nullable(),
      spentCents: cents.nullable(),
      remainingCents: cents.nullable().describe("Pode ser negativo depois do teto"),
      usedPct: percentSchema.nullable(),
      projectedCents: cents.nullable().describe("Projeção linear até o fim do mês"),
      status: budgetStatusSchema.nullable(),
      noticesSent: z.array(z.number().int()).describe("Faixas já avisadas no mês (80, 100)"),
    }),
  ),
});
export type BudgetSummaryResponse = z.output<typeof budgetSummaryResponseSchema>;
