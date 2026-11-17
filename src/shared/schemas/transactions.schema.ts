import { z } from "zod";
import { categoryRuleSchema } from "./categories.schema";
import { spendingTransactionSchema } from "./insights.schema";
import { cursorPaginationQuerySchema } from "./pagination.schema";

const day = z.iso.date();

export const transactionSchema = spendingTransactionSchema.extend({
  note: z.string().nullable().describe("Nota do usuário"),
});
export type Transaction = z.output<typeof transactionSchema>;

/** `GET /v1/transactions`: filtros combináveis, do mais recente ao mais antigo. */
export const transactionListQuerySchema = z.object({
  from: day.optional().describe("Primeiro dia (São Paulo)"),
  to: day.optional().describe("Último dia (São Paulo)"),
  accountId: z.uuid().optional(),
  categoryId: z
    .string()
    .regex(/^[a-z][a-z_]*$/)
    .optional()
    .describe("Categoria de cima inclui as subcategorias; `uncategorized` = sem categoria"),
  direction: z.enum(["debit", "credit"]).optional(),
  kind: spendingTransactionSchema.shape.kind.optional(),
  q: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .optional()
    .describe("Trecho da descrição ou do estabelecimento"),
  cursor: cursorPaginationQuerySchema.shape.cursor,
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type TransactionListQuery = z.output<typeof transactionListQuerySchema>;

export const transactionListResponseSchema = z.object({
  data: z.array(transactionSchema),
  nextCursor: z.string().nullable(),
});
export type TransactionListResponse = z.output<typeof transactionListResponseSchema>;

/**
 * Body de `PATCH /v1/transactions/:id`. `categoryId` vira escolha à mão (nunca sobrescrita por
 * regra); `null` deixa sem categoria. `applyToFuture` cria (ou atualiza) a regra do
 * estabelecimento; `applyToPast` também reaplica a regra nos últimos 90 dias.
 */
export const updateTransactionRequestSchema = z
  .strictObject({
    categoryId: z
      .string()
      .regex(/^[a-z][a-z_]*$/)
      .nullable()
      .optional(),
    note: z.string().trim().max(500).nullable().optional().describe("Vazio ou null apaga"),
    applyToFuture: z.boolean().optional().describe("Aplicar aos próximos deste estabelecimento"),
    applyToPast: z.boolean().optional().describe("Também nos últimos 90 dias"),
  })
  .refine((body) => body.categoryId !== undefined || body.note !== undefined, {
    message: "Mande a categoria ou a nota.",
  })
  .refine((body) => !body.applyToFuture || typeof body.categoryId === "string", {
    message: "Aplicar aos próximos precisa de uma categoria.",
    path: ["applyToFuture"],
  })
  .refine((body) => !body.applyToPast || body.applyToFuture === true, {
    message: "Reaplicar nos últimos 90 dias vem junto com aplicar aos próximos.",
    path: ["applyToPast"],
  });
export type UpdateTransactionRequest = z.output<typeof updateTransactionRequestSchema>;

export const updateTransactionResponseSchema = z.object({
  transaction: transactionSchema,
  rule: categoryRuleSchema.nullable().describe("A regra criada ou atualizada, com applyToFuture"),
  reapplyQueued: z.boolean().describe("Reaplicação nos últimos 90 dias enfileirada"),
});
export type UpdateTransactionResponse = z.output<typeof updateTransactionResponseSchema>;

export const transactionIdParamSchema = z.object({ id: z.uuid() });
