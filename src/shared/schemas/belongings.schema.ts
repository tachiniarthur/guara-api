import { z } from "zod";
import { centsSchema } from "./investments.schema";

export const BELONGING_KINDS = ["real_estate", "vehicle"] as const;
export const belongingKindSchema = z.enum(BELONGING_KINDS);

const day = z.iso.date();
const name = z.string().trim().min(1).max(120);

/**
 * Body de `POST /v1/belongings`. Valor e saldo devedor informados pelo usuário (veículo também,
 * por enquanto: a integração com a tabela FIPE ficou para depois).
 */
export const createBelongingRequestSchema = z.strictObject({
  kind: belongingKindSchema,
  name,
  valueCents: centsSchema,
  valueDate: day.optional().describe("Data do valor. Padrão: hoje"),
  debtCents: centsSchema.nullable().optional().describe("Saldo devedor (financiamento)"),
});
export type CreateBelongingRequest = z.output<typeof createBelongingRequestSchema>;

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
  valueSource: z.enum(["manual", "fipe"]),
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
