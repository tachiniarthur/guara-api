import { z } from "zod";
import { percentSchema, signedCentsSchema } from "./common.schema";

/** Tipos de ativo do catálogo (coluna `asset_catalog.asset_type`). */
export const ASSET_TYPES = [
  "stock",
  "unit",
  "fii",
  "etf",
  "bdr",
  "fund",
  "index",
  "crypto",
] as const;
export const assetTypeSchema = z.enum(ASSET_TYPES);
export type AssetType = z.output<typeof assetTypeSchema>;

/** Janelas do gráfico de histórico. */
export const MARKET_HISTORY_RANGES = ["1mo", "3mo", "6mo", "1y", "5y"] as const;
export const marketHistoryRangeSchema = z.enum(MARKET_HISTORY_RANGES);
export type MarketHistoryRange = z.output<typeof marketHistoryRangeSchema>;

/** Períodos dos indicadores de desempenho da página do ativo. */
export const PERFORMANCE_PERIODS = ["1mo", "3mo", "6mo", "1y"] as const;
export const performancePeriodSchema = z.enum(PERFORMANCE_PERIODS);
export type PerformancePeriod = z.output<typeof performancePeriodSchema>;

/** Recursos que o plano atual da Brapi não cobre e por isso vieram `null`. */
export const DATA_PLAN_LIMITS = ["dividends", "fundamentals", "long_history"] as const;

/** Ticker normalizado em maiúsculas (ações "PETR4", índices "^BVSP", cripto "BTC"). */
export const tickerSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9^.-]{1,20}$/, { message: "ticker inválido" });

const day = z.iso.date();
/** Porcentagem como string decimal com duas casas ("-2.82"). */
/** Valor por ação em reais, string decimal sem arredondar ("0.47156696"). */
const perShare = z.string().regex(/^-?\d+(\.\d+)?$/);

export const assetSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(40),
  type: assetTypeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type AssetSearchQuery = z.output<typeof assetSearchQuerySchema>;

export const assetSummarySchema = z.object({
  symbol: z.string(),
  name: z.string(),
  longName: z.string().nullable(),
  assetType: assetTypeSchema,
  sector: z.string().nullable(),
  logoUrl: z.string().nullable(),
  currency: z.string(),
});
export type AssetSummary = z.output<typeof assetSummarySchema>;

export const assetSearchResponseSchema = z.object({ data: z.array(assetSummarySchema) });
export type AssetSearchResponse = z.output<typeof assetSearchResponseSchema>;

export const symbolParamSchema = z.object({ symbol: tickerSchema });

export const quotesQuerySchema = z.object({
  symbols: z
    .string()
    .transform((value) =>
      value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    )
    .pipe(z.array(tickerSchema).min(1, { message: "informe ao menos um ticker" }).max(20))
    // Depois de normalizar: "petr4,PETR4" é um ticker só.
    .transform((symbols) => [...new Set(symbols)]),
});

/** Cotação. Campo que a fonte não mandou vem `null`; ticker sem cotação vem com tudo `null`. */
export const quoteSchema = z.object({
  symbol: z.string(),
  priceCents: signedCentsSchema.nullable(),
  previousCloseCents: signedCentsSchema.nullable(),
  changePercent: percentSchema.nullable().describe("variação do dia, em %"),
  dayHighCents: signedCentsSchema.nullable(),
  dayLowCents: signedCentsSchema.nullable(),
  week52HighCents: signedCentsSchema.nullable().describe("máxima de 52 semanas"),
  week52LowCents: signedCentsSchema.nullable().describe("mínima de 52 semanas"),
  quotedAt: z.iso.datetime().nullable().describe("horário da cotação informado pela fonte"),
  fetchedAt: z.iso.datetime().nullable().describe("quando a API buscou a cotação"),
});
export type Quote = z.output<typeof quoteSchema>;

export const quotesResponseSchema = z.object({
  marketOpen: z.boolean().describe("pregão da B3 aberto agora"),
  data: z.array(quoteSchema),
});
export type QuotesResponse = z.output<typeof quotesResponseSchema>;

export const historyQuerySchema = z.object({ range: marketHistoryRangeSchema.default("1y") });

export const historyResponseSchema = z.object({
  symbol: z.string(),
  requestedRange: marketHistoryRangeSchema,
  range: z.string().describe("janela servida; menor que a pedida quando o plano limita"),
  limitedByPlan: z.boolean(),
  points: z.array(z.object({ date: day, closeCents: signedCentsSchema.nullable() })),
});
export type HistoryResponse = z.output<typeof historyResponseSchema>;

export const performanceSchema = z.object({
  period: performancePeriodSchema,
  from: day.nullable(),
  to: day.nullable(),
  returnPct: percentSchema.nullable().describe("retorno no período (fechamento ajustado)"),
  cdiPct: percentSchema.nullable().describe("CDI acumulado no mesmo período"),
  volatilityPct: percentSchema.nullable().describe("volatilidade anualizada"),
  sharpe: z
    .string()
    .regex(/^-?\d+\.\d{2}$/)
    .nullable()
    .describe("índice de Sharpe com o CDI como taxa livre de risco"),
});
export type Performance = z.output<typeof performanceSchema>;

export const assetDetailResponseSchema = z.object({
  asset: assetSummarySchema,
  quote: quoteSchema,
  performance: z.array(performanceSchema),
  fundamentals: z
    .object({
      endDate: day.describe("encerramento do último balanço anual"),
      totalAssetsCents: signedCentsSchema.nullable(),
      totalLiabilitiesCents: signedCentsSchema.nullable(),
      equityCents: signedCentsSchema.nullable(),
      cashCents: signedCentsSchema.nullable(),
    })
    .nullable(),
  dividends: z
    .object({
      last12Months: z.array(
        z.object({
          label: z.string(),
          ratePerShare: perShare,
          lastDatePrior: day.nullable().describe("data com"),
          exDate: day.nullable(),
          paymentDate: day.nullable(),
        }),
      ),
      totalPerShare: perShare.describe(
        "soma por ação dos proventos com data com nos últimos 12 meses",
      ),
      dividendYieldPct: percentSchema.nullable(),
    })
    .nullable(),
  corporateEvents: z
    .array(
      z.object({
        label: z.string(),
        factor: perShare,
        description: z.string().nullable(),
        lastDatePrior: day.nullable(),
        exDate: day.nullable(),
      }),
    )
    .nullable(),
  dataPlanLimits: z
    .array(z.enum(DATA_PLAN_LIMITS))
    .describe("o que veio null porque o plano atual da fonte de dados não cobre"),
});
export type AssetDetailResponse = z.output<typeof assetDetailResponseSchema>;

/** Bolsa no padrão ISO 10383 (XNAS, ARCX, BVMF). */
export const micCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{4}$/, { message: "use o código da bolsa com 4 letras (ex.: XNAS, ARCX)" });

/** Query de `GET /v1/market/assets/:symbol/quote`. Sem `mic`, a B3. */
export const assetQuoteQuerySchema = z.object({
  mic: micCodeSchema.optional().describe("Bolsa (ISO 10383). Padrão: B3"),
});

/** Texto decimal (preço na moeda do ativo, câmbio): nunca float. */
const decimalText = z.string().regex(/^\d+(\.\d+)?$/);

/**
 * Cotação de um ativo de qualquer mercado, na moeda dele e em reais. Dado ausente vem `null`
 * (o app mostra "—"): sem cotação, sem câmbio ou fora da licença dos dados dos EUA.
 */
export const assetQuoteResponseSchema = z.object({
  symbol: z.string(),
  micCode: z.string().nullable().describe("null = B3"),
  currency: z.string().nullable().describe("moeda do ativo (ISO 4217)"),
  price: decimalText.nullable().describe("último preço na moeda do ativo"),
  previousClose: decimalText.nullable(),
  changePercent: percentSchema.nullable().describe("variação do dia, em %"),
  priceBrlCents: signedCentsSchema.nullable().describe("preço em centavos de real"),
  fx: z
    .object({
      pair: z.string().describe('ex.: "USD-BRL"'),
      rate: decimalText.describe("reais por 1 unidade da moeda do ativo"),
      date: day.describe("dia do câmbio usado"),
      kind: z.enum(["close", "spot"]).describe("close = fechamento PTAX; spot = do momento"),
    })
    .nullable()
    .describe("câmbio usado na conversão; null para ativo em real ou sem câmbio"),
  asOf: z.iso.datetime().nullable().describe("última negociação, segundo a fonte"),
  fetchedAt: z.iso.datetime().nullable().describe("quando a cotação foi buscada na fonte"),
  source: z.enum(["brapi", "twelve_data"]).nullable(),
  delayed: z.boolean().nullable(),
});
export type AssetQuoteResponse = z.output<typeof assetQuoteResponseSchema>;
