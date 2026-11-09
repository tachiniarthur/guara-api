import { z } from "zod";
import { ALERT_DIRECTIONS, ALERT_STATUSES } from "../price-alerts";
import { percentSchema } from "./investor-profile.schema";
import { micCodeSchema, tickerSchema } from "./market.schema";

export const alertDirectionSchema = z.enum(ALERT_DIRECTIONS);
export const alertStatusSchema = z.enum(ALERT_STATUSES);
/** Preço-alvo em centavos da moeda do ativo (até 100 milhões por unidade). */
const targetPriceSchema = z.number().int().min(1).max(10_000_000_000);

/** Body de `POST /v1/price-alerts`. */
export const createPriceAlertRequestSchema = z.strictObject({
  symbol: tickerSchema,
  micCode: micCodeSchema
    .optional()
    .describe("Bolsa dos EUA (XNAS, XNYS, ARCX, BATS, XASE). Ausente = B3"),
  direction: alertDirectionSchema.describe(
    "buy: avisar quando cair até o alvo; sell: quando subir",
  ),
  targetPriceCents: targetPriceSchema.describe(
    "Centavos da moeda do ativo: reais na B3, dólares nos EUA (30000 = US$ 300,00)",
  ),
});
export type CreatePriceAlertRequest = z.output<typeof createPriceAlertRequestSchema>;

/** Body de `PATCH /v1/price-alerts/:id`. Só alerta ativo; disparado não volta (crie outro). */
export const updatePriceAlertRequestSchema = z
  .strictObject({
    direction: alertDirectionSchema.optional(),
    targetPriceCents: targetPriceSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "nada para alterar" });
export type UpdatePriceAlertRequest = z.output<typeof updatePriceAlertRequestSchema>;

export const priceAlertIdParamSchema = z.object({ id: z.uuid() });

export const priceAlertListQuerySchema = z.object({
  status: alertStatusSchema.optional().describe("Sem filtro: todos"),
});
export type PriceAlertListQuery = z.output<typeof priceAlertListQuerySchema>;

export const priceAlertSchema = z.object({
  id: z.uuid(),
  symbol: z.string(),
  micCode: z.string().nullable().describe("Bolsa de fora (ISO 10383); null = B3"),
  currency: z.string().describe("Moeda do alvo e dos preços (BRL ou USD)"),
  assetName: z.string().nullable(),
  direction: alertDirectionSchema,
  targetPriceCents: z.number().int(),
  status: alertStatusSchema,
  currentPriceCents: z.number().int().nullable().describe("null: sem cotação agora"),
  quotedAt: z.iso.datetime().nullable(),
  distanceCents: z
    .number()
    .int()
    .nullable()
    .describe("alvo − preço atual: negativo = precisa cair; positivo = precisa subir"),
  distancePct: percentSchema.nullable().describe("A distância em % do preço atual"),
  triggeredAt: z.iso.datetime().nullable(),
  triggeredPriceCents: z.number().int().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type PriceAlert = z.output<typeof priceAlertSchema>;

export const priceAlertListResponseSchema = z.object({
  data: z.array(priceAlertSchema),
  limit: z
    .number()
    .int()
    .nullable()
    .describe("Máximo de alertas ativos no plano; null = sem limite"),
  activeCount: z.number().int(),
});
export type PriceAlertListResponse = z.output<typeof priceAlertListResponseSchema>;
