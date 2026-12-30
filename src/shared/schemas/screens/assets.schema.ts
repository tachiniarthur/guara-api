import { z } from "zod";
import { MARKET_HISTORY_RANGES } from "../market.schema";
import {
  changeDirectionSchema,
  labeledValueSchema,
  moneyValueSchema,
  percentChangeSchema,
  percentValueSchema,
} from "./formatted.schema";
import { positionItemSchema } from "./investments.schema";

/** `GET /v1/screens/investments/positions/:id`: a página de uma posição. */
export const positionScreenResponseSchema = positionItemSchema.omit({ originDetail: true }).extend({
  isManual: z.boolean().describe("Só o cadastro manual pode ser corrigido"),
  hasTicker: z.boolean(),
  exchangeLabel: z.string().nullable().describe("Bolsa de fora do Brasil"),
  price: z.string().nullable(),
  averagePriceBrl: moneyValueSchema.nullable().describe("Para a linha do gráfico"),
  cost: moneyValueSchema,
  gain: z.object({ formatted: z.string(), direction: changeDirectionSchema }),
  valuedLabel: z.string().describe('"Cotação de 16/11"'),
  isValueStale: z.boolean().describe("Valor informado há mais de 30 dias"),
  form: z.object({
    name: z.string(),
    quantity: z.string().describe('Decimal sem zeros sobrando ("0.5")'),
    averagePriceCents: z.number().int(),
    manualValueCents: z.number().int().nullable(),
    currency: z.string().describe("Moeda das movimentações (BRL ou USD)"),
  }),
});
export type PositionScreenResponse = z.output<typeof positionScreenResponseSchema>;

/** `GET /v1/screens/investments/positions/:id/market`: cotação, desempenho e proventos. */
export const positionMarketResponseSchema = z.object({
  sector: z.string().nullable(),
  price: moneyValueSchema,
  dayChange: percentChangeSchema,
  quotedLabel: z.string().nullable().describe('"16/11 às 17:07"'),
  week52: z
    .object({
      lowest: moneyValueSchema,
      highest: moneyValueSchema,
      positionPct: z.number().describe("Onde a cotação está na faixa, de 0 a 100"),
    })
    .nullable(),
  performance: z.array(
    z.object({
      period: z.string(),
      returnRate: z.string(),
      cdi: z.string(),
      volatility: z.string(),
      sharpe: z.string(),
    }),
  ),
  balanceSheet: z
    .object({ caption: z.string(), items: z.array(labeledValueSchema) })
    .nullable()
    .describe("Último balanço anual (só ações)"),
  dividends: z
    .object({
      countLabel: z.string().describe('"4 pagamentos"'),
      perShare: z.string(),
      yieldLabel: z.string(),
      items: z.array(labeledValueSchema.extend({ detail: z.string() })),
    })
    .nullable(),
  dividendsNote: z.string().describe("O que dizer quando não há proventos para listar"),
  corporateEvents: z.array(
    z.object({
      label: z.string(),
      description: z.string().nullable(),
      dateLabel: z.string(),
      factorLabel: z.string(),
    }),
  ),
  coverageNote: z.string().nullable().describe("O que a fonte de dados não cobre"),
});
export type PositionMarketResponse = z.output<typeof positionMarketResponseSchema>;

export const positionHistoryQuerySchema = z.object({
  range: z.enum(MARKET_HISTORY_RANGES).default("1y"),
});
export type PositionHistoryQuery = z.output<typeof positionHistoryQuerySchema>;

/** `GET /v1/screens/investments/positions/:id/history?range=`: o gráfico de fechamento. */
export const positionHistoryResponseSchema = z.object({
  range: z.enum(MARKET_HISTORY_RANGES),
  description: z.string().describe("O gráfico em palavras, para leitores de tela"),
  points: z.array(z.object({ label: z.string(), closeCents: z.number().int() })),
  limitNote: z.string().nullable().describe("A fonte cobre menos que o período pedido"),
  stats: z
    .object({
      change: percentValueSchema.extend({ direction: changeDirectionSchema }),
      cdiLabel: z.string().nullable().describe('"CDI +10%"'),
      highest: moneyValueSchema,
      lowest: moneyValueSchema,
    })
    .nullable()
    .describe("null com menos de dois fechamentos"),
});
export type PositionHistoryResponse = z.output<typeof positionHistoryResponseSchema>;

/** `GET /v1/screens/investments/positions/:id/details`: as fichas da posição e do ativo. */
export const positionDetailsResponseSchema = z.object({
  name: z.string(),
  description: z.string(),
  sections: z.array(z.object({ title: z.string(), items: z.array(labeledValueSchema) })),
  sourceNote: z.string(),
});
export type PositionDetailsResponse = z.output<typeof positionDetailsResponseSchema>;
