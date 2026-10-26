import { z } from "zod";

export const CATEGORY_KINDS = ["expense", "income", "transfer"] as const;
export const categoryKindSchema = z
  .enum(CATEGORY_KINDS)
  .describe("expense: gasto; income: receita; transfer: movimentação entre contas e investimentos");

export const subcategorySchema = z.object({
  id: z.string().describe("Slug estável em inglês, o que o lançamento guarda"),
  name: z.string(),
});

export const categorySchema = z.object({
  id: z.string().describe("Slug estável em inglês, o que o lançamento guarda"),
  name: z.string(),
  kind: categoryKindSchema,
  subcategories: z.array(subcategorySchema),
});
export type Category = z.output<typeof categorySchema>;

/** Resposta de `GET /v1/categories`: categorias na ordem de exibição, com as subcategorias. */
export const categoryListResponseSchema = z.object({ data: z.array(categorySchema) });
export type CategoryListResponse = z.output<typeof categoryListResponseSchema>;

// --- Regras de categorização ---------------------------------------------------------------

export const CATEGORY_RULE_MATCH_TYPES = ["merchant", "description"] as const;
export const categoryRuleMatchTypeSchema = z
  .enum(CATEGORY_RULE_MATCH_TYPES)
  .describe("merchant: estabelecimento igual; description: texto contido na descrição");

const categoryId = z.string().regex(/^[a-z][a-z_]*$/, "id de categoria");
const ruleCents = z.number().int().min(0).max(100_000_000_000);

/** Body de `POST /v1/category-rules`. O `pattern` é normalizado (sem acento, minúsculo). */
export const createCategoryRuleRequestSchema = z
  .strictObject({
    categoryId,
    matchType: categoryRuleMatchTypeSchema,
    pattern: z.string().trim().min(2).max(120),
    accountId: z.uuid().nullable().optional().describe("Só nesta conta. Padrão: todas"),
    minAmountCents: ruleCents.nullable().optional(),
    maxAmountCents: ruleCents.nullable().optional(),
  })
  .refine(
    (body) =>
      body.minAmountCents == null ||
      body.maxAmountCents == null ||
      body.minAmountCents <= body.maxAmountCents,
    { message: "o valor mínimo passa do máximo", path: ["minAmountCents"] },
  );
export type CreateCategoryRuleRequest = z.output<typeof createCategoryRuleRequestSchema>;

/** Body de `PATCH /v1/category-rules/:id`. `null` limpa conta e faixa de valor. */
export const updateCategoryRuleRequestSchema = z
  .strictObject({
    categoryId: categoryId.optional(),
    matchType: categoryRuleMatchTypeSchema.optional(),
    pattern: z.string().trim().min(2).max(120).optional(),
    accountId: z.uuid().nullable().optional(),
    minAmountCents: ruleCents.nullable().optional(),
    maxAmountCents: ruleCents.nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "nada para alterar" });
export type UpdateCategoryRuleRequest = z.output<typeof updateCategoryRuleRequestSchema>;

export const categoryRuleIdParamSchema = z.object({ id: z.uuid() });

export const categoryRuleSchema = z.object({
  id: z.uuid(),
  categoryId: z.string(),
  matchType: categoryRuleMatchTypeSchema,
  pattern: z.string().describe("Já normalizado: sem acento, minúsculo"),
  accountId: z.uuid().nullable(),
  minAmountCents: z.number().int().nullable(),
  maxAmountCents: z.number().int().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type CategoryRule = z.output<typeof categoryRuleSchema>;

export const categoryRuleListResponseSchema = z.object({ data: z.array(categoryRuleSchema) });
export type CategoryRuleListResponse = z.output<typeof categoryRuleListResponseSchema>;

/** Resposta de `POST /v1/category-rules/:id/apply` (202): o job foi enfileirado. */
export const applyCategoryRuleResponseSchema = z.object({ queued: z.literal(true) });
