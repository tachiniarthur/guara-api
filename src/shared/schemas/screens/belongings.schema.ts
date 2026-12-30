import { z } from "zod";
import { belongingKindSchema } from "../belongings.schema";
import { MAX_AMOUNT_CENTS } from "../../portfolio";
import { moneyValueSchema } from "./formatted.schema";

/** `GET /v1/screens/investments/belongings/:id`: a página de um imóvel ou veículo. */
export const belongingScreenResponseSchema = z.object({
  id: z.uuid(),
  kind: belongingKindSchema,
  name: z.string(),
  caption: z.string().describe('"Imóvel · financiado"'),
  value: moneyValueSchema,
  valuedLabel: z.string().describe('"Valor informado por você em 12/08/2026"'),
  net: moneyValueSchema.describe("Valor menos o saldo devedor"),
  netWorthShareLabel: z.string().describe('"50% do total"; "—" sem patrimônio positivo'),
  financing: z
    .object({
      debt: moneyValueSchema,
      paidPct: z.number().int().nullable().describe("Quanto do valor já é da pessoa, 0 a 100"),
    })
    .nullable()
    .describe("null: quitado"),
  form: z.object({
    name: z.string(),
    valueCents: z.number().int(),
    valueDate: z.iso.date(),
    debtCents: z.number().int().nullable(),
  }),
});
export type BelongingScreenResponse = z.output<typeof belongingScreenResponseSchema>;

const optionalCents = z.coerce.number().int().min(0).max(MAX_AMOUNT_CENTS).optional();

export const belongingPreviewQuerySchema = z.object({
  valueCents: optionalCents,
  debtCents: optionalCents,
});
export type BelongingPreviewQuery = z.output<typeof belongingPreviewQuerySchema>;

/** `GET /v1/screens/investments/belongings/preview`: o patrimônio com um bem novo. */
export const belongingPreviewResponseSchema = z.object({
  netWorthToday: moneyValueSchema,
  netWorthAfter: moneyValueSchema,
  addedLabel: z.string().describe('"+R$ 600.000,00"; "—" sem valor'),
  net: moneyValueSchema,
});
export type BelongingPreviewResponse = z.output<typeof belongingPreviewResponseSchema>;
