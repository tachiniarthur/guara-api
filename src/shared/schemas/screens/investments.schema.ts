import { z } from "zod";
import { belongingKindSchema } from "../belongings.schema";
import { EVOLUTION_PERIODS, instrumentTypeSchema, riskLevelSchema } from "../investments.schema";
import { assetClassSchema } from "../investor-profile.schema";
import { priceAlertRowSchema } from "./alerts.schema";
import { allocationViewSchema } from "./allocation.schema";
import {
  changeDirectionSchema,
  labeledValueSchema,
  moneyValueSchema,
  percentChangeSchema,
  percentValueSchema,
} from "./formatted.schema";

export const positionOriginSchema = z.enum(["manual", "open_finance"]);

/** Uma posição numa lista da carteira. */
export const positionItemSchema = z.object({
  id: z.uuid(),
  name: z.string().describe("O ticker; sem ele, o nome"),
  description: z.string(),
  assetClassLabel: z.string(),
  instrumentType: instrumentTypeSchema,
  instrumentLabel: z.string(),
  risk: riskLevelSchema,
  riskLabel: z.string(),
  origin: positionOriginSchema,
  originLabel: z.string(),
  originDetail: z.string().nullable().describe('Cadastro manual: "valor de 16/11"'),
  quantity: z.string().nullable().describe("Só com ticker"),
  averagePrice: z.string().nullable().describe("Só com ticker; em US$ para ativo dos EUA"),
  value: moneyValueSchema,
  originalValue: z.string().nullable().describe("O valor em US$ (ativo dos EUA)"),
  share: percentValueSchema.describe("Parte da carteira"),
  returnRate: percentChangeSchema.describe("Rentabilidade sobre o custo"),
  hasMarketPage: z.boolean().describe("Ativo da B3 ou cripto: há cotação e histórico"),
});
export type PositionItem = z.output<typeof positionItemSchema>;

const positionClassSchema = z.object({
  assetClass: assetClassSchema,
  label: z.string(),
  countLabel: z.string().describe('"3 posições": todas as da classe'),
  total: moneyValueSchema,
  share: percentValueSchema,
  positions: z.array(positionItemSchema),
});
export type PositionClass = z.output<typeof positionClassSchema>;

const statSchema = labeledValueSchema.extend({ id: z.string(), detail: z.string() });

/** `GET /v1/screens/investments`. */
export const investmentsScreenResponseSchema = z.object({
  isEmpty: z.boolean().describe("Sem posição, sem bem e sem alerta de preço"),
  updatedLabel: z.string().describe('"Valores de 16/11"'),
  duplicatesNote: z.string().nullable(),
  portfolio: z.object({
    invested: moneyValueSchema,
    monthChange: z.object({
      label: z.string().describe('"+R$ 120,00 em novembro (+1,2%)"; "—" sem base'),
      direction: changeDirectionSchema,
    }),
    netWorth: moneyValueSchema.describe("Investimentos mais bens, menos as dívidas dos bens"),
    belongings: moneyValueSchema,
    stats: z.array(statSchema),
  }),
  positions: z.object({
    count: z.number().int(),
    countLabel: z.string(),
    classes: z.array(positionClassSchema).describe("Só as maiores posições da carteira"),
    others: z
      .object({ label: z.string(), total: moneyValueSchema, share: percentValueSchema })
      .nullable()
      .describe("As que não aparecem na lista"),
  }),
  exposure: z.object({
    countries: z.array(
      z.object({
        code: z.string().nullable().describe("ISO 3166-1 alfa-2; null = sem país definido"),
        name: z.string(),
        detail: z.string().describe('"3 posições: ação, fii e etf"'),
        sharePct: z.number().int(),
        value: moneyValueSchema,
        assets: z
          .array(z.object({ id: z.uuid(), name: z.string(), value: moneyValueSchema }))
          .describe("As cinco maiores posições"),
      }),
    ),
    abroadPct: z.number().int().nullable().describe("Fora do Brasil; null sem valor conhecido"),
  }),
  belongings: z.array(
    z.object({
      id: z.uuid(),
      kind: belongingKindSchema,
      name: z.string(),
      value: moneyValueSchema,
      detail: z.string().describe('"Imóvel · financiado"'),
      shortDetail: z.string().describe('"Imóvel · saldo devedor R$ 210.000"'),
      source: z.string(),
      shortSource: z.string(),
      debtLabel: z.string(),
    }),
  ),
  priceAlerts: z.array(priceAlertRowSchema),
  allocation: allocationViewSchema,
});
export type InvestmentsScreenResponse = z.output<typeof investmentsScreenResponseSchema>;

/** `GET /v1/screens/investments/performance?period=`: a rentabilidade, mês a mês. */
export const performanceScreenResponseSchema = z.object({
  period: z.enum(EVOLUTION_PERIODS),
  title: z.string().describe('"Rentabilidade em 12 meses"'),
  total: z.string().describe('"+12,5%"'),
  totalDirection: changeDirectionSchema,
  cdiLabel: z.string().describe('"CDI no período: +10%"'),
  points: z.array(
    z.object({
      label: z.string().describe('"nov"; "nov/25" quando a série passa de um ano'),
      portfolio: percentValueSchema,
      cdi: percentValueSchema,
    }),
  ),
});
export type PerformanceScreenResponse = z.output<typeof performanceScreenResponseSchema>;

/** `GET /v1/screens/investments/positions`: a carteira inteira, por classe. */
export const positionsScreenResponseSchema = z.object({
  count: z.number().int(),
  countLabel: z.string(),
  total: moneyValueSchema,
  updatedLabel: z.string().describe('"valores de 16/11"'),
  unvaluedNote: z.string().nullable(),
  classCountLabel: z.string().describe('"3 classes"'),
  classes: z.array(positionClassSchema),
  byOrigin: z.array(labeledValueSchema),
});
export type PositionsScreenResponse = z.output<typeof positionsScreenResponseSchema>;

const duplicateSideSchema = z.object({ name: z.string(), details: z.array(labeledValueSchema) });
export type DuplicateSide = z.output<typeof duplicateSideSchema>;

/** `GET /v1/screens/investments/duplicates`: cadastros manuais repetidos no Open Finance. */
export const duplicatesScreenResponseSchema = z.object({
  note: z.string().nullable().describe("Aviso depois de conectar o banco; null sem repetidos"),
  pairs: z.array(
    z.object({
      manualId: z.uuid(),
      manual: duplicateSideSchema,
      openFinance: duplicateSideSchema,
    }),
  ),
});
export type DuplicatesScreenResponse = z.output<typeof duplicatesScreenResponseSchema>;
