/** Schemas de paginação por cursor (zod puro, sem Nest). */
import { z } from "zod";

export const PAGINATION_DEFAULT_LIMIT = 20;
export const PAGINATION_MAX_LIMIT = 100;

export const cursorPaginationQuerySchema = z.object({
  cursor: z.string().min(1).max(512).optional().describe("Cursor opaco devolvido em `nextCursor`"),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PAGINATION_MAX_LIMIT)
    .default(PAGINATION_DEFAULT_LIMIT)
    .describe("Itens por página"),
});
export type CursorPaginationQuery = z.output<typeof cursorPaginationQuerySchema>;

/** Resposta paginada: `{ data, nextCursor }`. `nextCursor` é `null` na última página. */
export function cursorPageSchema<T extends z.ZodType>(item: T) {
  return z.object({ data: z.array(item), nextCursor: z.string().nullable() });
}
export interface CursorPage<T> {
  data: T[];
  nextCursor: string | null;
}
