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
