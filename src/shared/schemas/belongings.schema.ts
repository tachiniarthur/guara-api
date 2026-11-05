import { z } from "zod";
import { centsSchema } from "./investments.schema";

export const BELONGING_KINDS = ["real_estate", "vehicle"] as const;
export const belongingKindSchema = z.enum(BELONGING_KINDS);

const day = z.iso.date();
const name = z.string().trim().min(1).max(120);

// --- Bens -----------------------------------------------------------------------------------

/**
 * Body de `POST /v1/belongings`. O valor é sempre o que a pessoa informa (sem tabela de preços).
 */
export const createBelongingRequestSchema = z.strictObject({
  kind: belongingKindSchema,
  name,
  valueCents: centsSchema.describe("Valor estimado pela pessoa"),
  valueDate: day.optional().describe("Data da estimativa. Padrão: hoje"),
  debtCents: centsSchema.nullable().optional().describe("Saldo devedor (financiamento)"),
});
export type CreateBelongingRequest = z.output<typeof createBelongingRequestSchema>;

/** Body de `PATCH /v1/belongings/:id`. Um valor novo sem data vale para hoje. */
export const updateBelongingRequestSchema = z
  .strictObject({
    name: name.optional(),
    valueCents: centsSchema.optional(),
    valueDate: day.optional(),
    debtCents: centsSchema.nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "nada para alterar" });
export type UpdateBelongingRequest = z.output<typeof updateBelongingRequestSchema>;

export const belongingIdParamSchema = z.object({ id: z.uuid() });

export const belongingSchema = z.object({
  id: z.uuid(),
  kind: belongingKindSchema,
  name: z.string(),
  valueCents: z.number().int(),
  valueDate: day,
  debtCents: z.number().int().nullable(),
  netCents: z.number().int().describe("Valor − saldo devedor"),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Belonging = z.output<typeof belongingSchema>;

export const belongingTotalsSchema = z.object({
  count: z.number().int(),
  valueCents: z.number().int(),
  debtCents: z.number().int(),
  netCents: z.number().int(),
});
export type BelongingTotals = z.output<typeof belongingTotalsSchema>;

export const belongingListResponseSchema = z.object({
  data: z.array(belongingSchema),
  totals: belongingTotalsSchema,
});
export type BelongingListResponse = z.output<typeof belongingListResponseSchema>;
