import { z } from "zod";
import { INSTRUMENT_TYPES, MOVEMENT_KINDS, RISK_LEVELS } from "../portfolio";
import { centsSchema, percentSchema, positiveCentsSchema } from "./common.schema";
import { assetClassSchema, investorProfileKindSchema } from "./investor-profile.schema";
import { micCodeSchema, tickerSchema } from "./market.schema";

export const instrumentTypeSchema = z.enum(INSTRUMENT_TYPES);
export const riskLevelSchema = z.enum(RISK_LEVELS);
export const positionSourceSchema = z.enum(["manual", "malvo"]);
export const movementKindSchema = z.enum(MOVEMENT_KINDS);

/** Quantidade em decimal com até 12 dígitos inteiros e 8 casas ("10", "0.00012345"). */
export const quantitySchema = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,8})?$/, {
    message: "quantidade inválida (até 12 dígitos inteiros e 8 casas decimais)",
  });
const day = z.iso.date();
/**
 * Valor na moeda do ativo (posição dos EUA, em US$), texto decimal com até 12 dígitos inteiros e
 * 10 casas ("185.42"). Nunca float.
 */
export const originalAmountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,10})?$/, {
    message: "valor inválido (use ponto e até 10 casas, ex.: 185.42)",
  });
/** País ISO 3166-1 alfa-2 ("BR", "US"). */
export const countrySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, { message: "use o código do país com 2 letras (ex.: BR, US)" });

const positionFields = {
  instrumentType: instrumentTypeSchema,
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .optional()
    .describe("Padrão: o nome do ativo no catálogo"),
  symbol: tickerSchema
    .optional()
    .describe("Obrigatório para ativos com ticker (ação, FII, ETF...)"),
  assetClass: assetClassSchema.optional().describe("Padrão: o do instrumento"),
  risk: riskLevelSchema.optional().describe("Padrão: o do instrumento"),
  country: countrySchema
    .nullable()
    .optional()
    .describe("Padrão: o do instrumento; null = sem país definido"),
  quantity: quantitySchema.describe('Sem quantidade (CDB, previdência), use "1"'),
  averagePriceCents: centsSchema
    .optional()
    .describe("Preço médio por unidade em reais, com custos. Obrigatório fora dos EUA"),
  micCode: micCodeSchema
    .optional()
    .describe("Bolsa dos EUA (XNAS, XNYS, ARCX, BATS, XASE). Ausente = B3"),
  originalAveragePrice: originalAmountSchema
    .optional()
    .describe("Ativo dos EUA: preço médio por unidade em US$, com custos"),
  purchasedOn: day
    .optional()
    .describe("Ativo dos EUA: dia da compra (o preço médio em reais usa o dólar desse dia)"),
  manualValueCents: centsSchema
    .optional()
    .describe("Valor atual informado. Obrigatório para ativos sem cotação"),
  manualValueDate: day.optional().describe("Data do valor informado. Padrão: hoje"),
};

/** Body de `POST /v1/investments/positions` e da prévia. */
export const createPositionRequestSchema = z.strictObject(positionFields);
export type CreatePositionRequest = z.output<typeof createPositionRequestSchema>;

/** Body de `PATCH /v1/investments/positions/:id`: correção, não gera movimentação. */
export const updatePositionRequestSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    assetClass: assetClassSchema.optional(),
    risk: riskLevelSchema.optional(),
    country: countrySchema.nullable().optional(),
    quantity: quantitySchema.optional(),
    averagePriceCents: centsSchema.optional().describe("Ativo do Brasil"),
    originalAveragePrice: originalAmountSchema
      .optional()
      .describe("Ativo dos EUA: preço médio em US$ (o em reais acompanha pelo câmbio da compra)"),
    manualValueCents: centsSchema.nullable().optional(),
    manualValueDate: day.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "nada para alterar" });
export type UpdatePositionRequest = z.output<typeof updatePositionRequestSchema>;

/** Body de `POST /v1/investments/positions/:id/movements`. */
export const createMovementRequestSchema = z.strictObject({
  kind: movementKindSchema,
  amountCents: positiveCentsSchema
    .optional()
    .describe("Valor aplicado ou resgatado em reais, com custos. Obrigatório fora dos EUA"),
  originalAmount: originalAmountSchema
    .optional()
    .describe("Posição dos EUA: valor em US$ (convertido pelo dólar do dia da movimentação)"),
  quantity: quantitySchema
    .refine((quantity) => Number(quantity) > 0, "informe uma quantidade maior que zero")
    .optional()
    .describe("Obrigatória para ativos com ticker; sem ela o movimento é só por valor"),
  occurredOn: day.describe("Data da movimentação (não pode ser futura)"),
});
export type CreateMovementRequest = z.output<typeof createMovementRequestSchema>;

export const positionIdParamSchema = z.object({ id: z.uuid() });

export const positionSchema = z.object({
  id: z.uuid(),
  assetClass: assetClassSchema,
  instrumentType: instrumentTypeSchema,
  name: z.string(),
  symbol: z.string().nullable(),
  risk: riskLevelSchema,
  quantity: z.string(),
  averagePriceCents: z.number().int(),
  costCents: z.number().int(),
  priceCents: z.number().int().nullable().describe("Cotação atual (só ativos com ticker)"),
  valueCents: z.number().int().nullable().describe("null: sem cotação e sem valor informado"),
  valuationSource: z
    .enum(["quote", "institution", "manual"])
    .nullable()
    .describe("Cotação do catálogo, valor informado pela instituição (Open Finance) ou manual"),
  valuedOn: day.nullable().describe("Data da cotação ou do valor informado"),
  manualValueCents: z.number().int().nullable(),
  manualValueDate: day.nullable(),
  manualValueStale: z.boolean().describe("Valor informado há mais de 30 dias"),
  gainCents: z.number().int().nullable(),
  returnPct: percentSchema.nullable(),
  portfolioPct: percentSchema.nullable().describe("% do valor investido avaliado"),
  country: z.string().nullable(),
  micCode: z.string().nullable().describe("Bolsa de fora (ISO 10383); null = Brasil"),
  currency: z.string().describe("Moeda do ativo (ISO 4217): BRL ou USD"),
  originalAveragePrice: z
    .string()
    .nullable()
    .describe("Ativo dos EUA: preço médio em US$ (o em reais usa o dólar do dia da compra)"),
  originalPrice: z.string().nullable().describe("Ativo dos EUA: cotação atual em US$"),
  originalValue: z
    .string()
    .nullable()
    .describe("Ativo dos EUA: valor atual em US$ (quantidade × cotação), 2 casas"),
  fx: z
    .object({
      pair: z.string(),
      rate: z.string().describe("reais por dólar usado no valor atual"),
      date: day,
      kind: z.enum(["close", "spot"]),
    })
    .nullable()
    .describe("Câmbio usado no valor atual em reais; null fora dos EUA ou sem câmbio"),
  source: positionSourceSchema,
  externalId: z.string().nullable(),
  issuer: z.string().nullable().describe("Emissor (renda fixa, Open Finance)"),
  issuedOn: day.nullable().describe("Data de emissão"),
  purchasedOn: day.nullable().describe("Data da aplicação"),
  maturesOn: day.nullable().describe("Vencimento (renda fixa)"),
  ratePct: z
    .string()
    .nullable()
    .describe("Taxa sobre o indexador em % (110 = 110% do CDI); com rateIndex"),
  rateIndex: z.enum(["cdi", "selic", "ipca", "igpm", "prefixed", "other"]).nullable(),
  fixedAnnualRatePct: z.string().nullable().describe("Parte prefixada da taxa, em % ao ano"),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Position = z.output<typeof positionSchema>;

export const POSITION_SORTS = ["value", "portfolio_pct", "return_pct"] as const;

export const positionListQuerySchema = z.object({
  groupBy: z.enum(["none", "class"]).default("none"),
  sortBy: z.enum(POSITION_SORTS).default("value"),
  order: z.enum(["asc", "desc"]).default("desc"),
});
export type PositionListQuery = z.output<typeof positionListQuerySchema>;

export const positionGroupSchema = z.object({
  assetClass: assetClassSchema,
  label: z.string(),
  valueCents: z.number().int(),
  pct: percentSchema.nullable(),
  positions: z.array(positionSchema),
});

/** `groups` vem `null` em `groupBy=none`; `data` sempre traz a lista inteira ordenada. */
export const positionListResponseSchema = z.object({
  groupBy: z.enum(["none", "class"]),
  data: z.array(positionSchema),
  groups: z.array(positionGroupSchema).nullable(),
});
export type PositionListResponse = z.output<typeof positionListResponseSchema>;

/** Cadastro manual igual a uma posição do Open Finance (a carteira conta as duas). */
export const duplicatePositionsResponseSchema = z.object({
  data: z.array(
    z.object({
      manual: positionSchema,
      openFinance: positionSchema.describe("a posição igual que chegou pelo Open Finance"),
    }),
  ),
});
export type DuplicatePositionsResponse = z.output<typeof duplicatePositionsResponseSchema>;

export const movementSchema = z.object({
  id: z.uuid(),
  positionId: z.uuid(),
  kind: movementKindSchema,
  amountCents: z.number().int(),
  quantity: z.string().nullable(),
  occurredOn: day,
  createdAt: z.iso.datetime(),
});

export const movementResponseSchema = z.object({
  movement: movementSchema,
  position: positionSchema,
});
export type MovementResponse = z.output<typeof movementResponseSchema>;

export const allocationComparisonItemSchema = z.object({
  assetClass: assetClassSchema,
  label: z.string(),
  valueCents: z.number().int(),
  currentPct: percentSchema,
  targetPct: percentSchema.nullable(),
  differencePp: percentSchema.nullable().describe("atual − alvo, em pontos percentuais"),
  status: z.enum(["aligned", "above", "below"]).nullable(),
  message: z.string().nullable().describe("Texto neutro: descreve a diferença, não recomenda"),
});

/** `GET /v1/investments/allocation`. Bens não entram. */
export const allocationResponseSchema = z.object({
  profile: investorProfileKindSchema.nullable(),
  investedCents: z.number().int(),
  unvaluedPositions: z.number().int(),
  items: z.array(allocationComparisonItemSchema),
});
export type AllocationResponse = z.output<typeof allocationResponseSchema>;

export const positionPreviewResponseSchema = z.object({
  position: positionSchema.omit({ id: true, createdAt: true, updatedAt: true }),
  profile: investorProfileKindSchema.nullable(),
  before: z.array(allocationComparisonItemSchema),
  after: z.array(allocationComparisonItemSchema),
  misaligned: z.boolean().describe("true se a posição afasta alguma classe do alvo do perfil"),
  warnings: z.array(z.object({ assetClass: assetClassSchema, message: z.string() })),
});
export type PositionPreviewResponse = z.output<typeof positionPreviewResponseSchema>;

/** `GET /v1/investments/summary`. */
export const investmentSummaryResponseSchema = z.object({
  investedCents: z.number().int().describe("Soma das posições com valor conhecido"),
  costCents: z.number().int(),
  gainCents: z.number().int(),
  returnPct: percentSchema.nullable().describe("Ganho sobre o custo das posições avaliadas"),
  monthChangeCents: z
    .number()
    .int()
    .nullable()
    .describe(
      "Ganho ou perda desde a última foto do mês anterior, sem contar aportes e resgates; null sem essa foto",
    ),
  unvaluedPositions: z.number().int(),
  year: z.number().int(),
  contributionsYearCents: z.number().int().describe("Soma dos aportes registrados no ano"),
  redemptionsYearCents: z.number().int(),
  dividendsYearCents: z
    .number()
    .int()
    .nullable()
    .describe("null até haver fonte de proventos por posição"),
  belongings: z.object({
    count: z.number().int(),
    valueCents: z.number().int(),
    debtCents: z.number().int(),
    netCents: z.number().int(),
  }),
  totalNetWorthCents: z.number().int().describe("Investido + bens − saldo devedor dos bens"),
});
export type InvestmentSummaryResponse = z.output<typeof investmentSummaryResponseSchema>;

export const EVOLUTION_PERIODS = ["6m", "12m", "all"] as const;
export const evolutionQuerySchema = z.object({
  period: z.enum(EVOLUTION_PERIODS).default("12m"),
});
export type EvolutionQuery = z.output<typeof evolutionQuerySchema>;

export const evolutionResponseSchema = z.object({
  period: z.enum(EVOLUTION_PERIODS),
  from: day.nullable(),
  to: day.nullable(),
  returnPct: percentSchema.nullable().describe("Rentabilidade por cotas no período"),
  cdiPct: percentSchema.nullable(),
  points: z.array(
    z.object({
      date: day,
      valueCents: z.number().int(),
      returnPct: percentSchema,
      cdiPct: percentSchema.nullable(),
    }),
  ),
});
export type EvolutionResponse = z.output<typeof evolutionResponseSchema>;

export const exposureResponseSchema = z.object({
  investedCents: z.number().int(),
  items: z.array(
    z.object({
      group: z.enum(["brazil", "abroad", "unknown"]),
      label: z.string(),
      valueCents: z.number().int(),
      pct: percentSchema.nullable(),
    }),
  ),
});
export type ExposureResponse = z.output<typeof exposureResponseSchema>;
