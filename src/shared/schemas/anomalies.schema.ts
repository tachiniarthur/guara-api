import { z } from "zod";
import { UNUSUAL_REASONS } from "../notifications/templates";

export const unusualReasonSchema = z
  .enum(UNUSUAL_REASONS)
  .describe(
    "amount: valor muito acima do normal; night: de madrugada; new_category: categoria nova; duplicate: possível cobrança duplicada",
  );
export const anomalyStatusSchema = z.enum(["pending", "recognized", "not_recognized"]);

/** Orientação mostrada quando o usuário não reconhece a compra (o app não contesta nada). */
export const NOT_RECOGNIZED_GUIDANCE =
  "Se você não reconhece esta compra, fale com o seu banco pelo app ou pela central dele para " +
  "contestar e, se for o caso, bloquear o cartão. O Guará só lê os seus dados e não consegue " +
  "cancelar a compra.";

export const anomalySchema = z.object({
  id: z.uuid(),
  reasons: z.array(unusualReasonSchema).describe("Do mais forte ao mais fraco"),
  status: anomalyStatusSchema,
  details: z.record(z.string(), z.unknown()),
  transaction: z.object({
    id: z.uuid(),
    accountId: z.uuid(),
    occurredOn: z.iso.date(),
    occurredAt: z.iso.datetime().nullable(),
    amountCents: z.number().int(),
    description: z.string(),
    merchantName: z.string().nullable(),
    categoryId: z.string().nullable(),
  }),
  guidance: z.string().nullable().describe("Orientação quando não reconhecida"),
  resolvedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type Anomaly = z.output<typeof anomalySchema>;

export const anomalyListQuerySchema = z.object({
  status: anomalyStatusSchema.optional().describe("Sem filtro: todas"),
});
export type AnomalyListQuery = z.output<typeof anomalyListQuerySchema>;

export const anomalyListResponseSchema = z.object({ data: z.array(anomalySchema) });
export type AnomalyListResponse = z.output<typeof anomalyListResponseSchema>;

/** Body de `PATCH /v1/anomalies/:id`: "reconheço" ou "não reconheço". */
export const updateAnomalyRequestSchema = z.strictObject({
  status: z.enum(["recognized", "not_recognized"]),
});
export type UpdateAnomalyRequest = z.output<typeof updateAnomalyRequestSchema>;

export const anomalyIdParamSchema = z.object({ id: z.uuid() });
