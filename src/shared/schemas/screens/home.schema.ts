import { z } from "zod";
import { UNUSUAL_REASONS } from "../../notifications/templates";
import { assetClassSchema } from "../investor-profile.schema";
import { moneyValueSchema, monthLabelsSchema, percentValueSchema } from "./formatted.schema";

/** Entradas e saídas acumuladas, ponto a ponto (dias do mês ou meses do ano). */
const cashFlowSchema = z.object({
  period: z.enum(["month", "year"]),
  pointCount: z.number().int().describe("Pontos do período inteiro: dias do mês ou 12 meses"),
  firstPoint: z
    .number()
    .int()
    .describe("Ponto do primeiro valor acumulado: dia 1 ou o primeiro mês com histórico"),
  currentPoint: z.number().int().describe("Último ponto com dado: hoje ou o mês atual"),
  accumulatedIncomeCents: z.array(z.number().int()),
  accumulatedSpentCents: z.array(z.number().int()),
  projectedSpentCents: z
    .number()
    .int()
    .nullable()
    .describe("Saídas previstas no fim do mês; null sem teto total"),
  balanceLabel: z.string().describe('"Sobrou R$ 420" ou "Faltou R$ 80"'),
  description: z.string().describe("O gráfico em palavras, para leitores de tela"),
});
export type HomeCashFlow = z.output<typeof cashFlowSchema>;

const pendingItemSchema = z.object({
  id: z.string(),
  kind: z.enum(["anomaly", "budget", "subscription"]),
  transactionId: z.uuid().nullable().describe("A compra a revisar, só na fora do padrão"),
  isUrgent: z.boolean(),
  title: z.string(),
  detail: z.string(),
  source: z.string(),
  reasons: z.array(z.enum(UNUSUAL_REASONS)).describe("Só nas compras fora do padrão"),
});
export type HomePendingItem = z.output<typeof pendingItemSchema>;

const summarySchema = z.object({
  balance: moneyValueSchema,
  balanceLabel: z.string(),
  rows: z.array(
    z.object({
      id: z.enum(["income", "spent", "left"]),
      label: z.string(),
      amount: moneyValueSchema,
      changeLabel: z.string().describe('Contra o mês anterior ("+10% vs outubro")'),
    }),
  ),
});
export type HomeSummary = z.output<typeof summarySchema>;

const overviewSchema = z.object({
  investments: z.object({
    total: moneyValueSchema,
    caption: z.string(),
    allocation: z.array(
      z.object({ assetClass: assetClassSchema, label: z.string(), share: percentValueSchema }),
    ),
  }),
  charges: z.object({
    monthlyTotal: moneyValueSchema,
    caption: z.string(),
    items: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        date: z.iso.date(),
        dateLabel: z.string(),
        amount: moneyValueSchema,
      }),
    ),
  }),
  goals: z.object({
    saved: moneyValueSchema,
    caption: z.string(),
    main: z
      .object({
        name: z.string(),
        progressPct: z.number().int(),
        saved: moneyValueSchema,
        target: moneyValueSchema,
      })
      .nullable()
      .describe("A de prazo mais próximo, ainda não atingida"),
  }),
  priceAlerts: z.object({
    countLabel: z.string(),
    caption: z.string(),
    nearest: z
      .object({
        symbol: z.string(),
        direction: z.enum(["buy", "sell"]),
        directionLabel: z.string(),
        distanceLabel: z.string(),
        progressPct: z.number().int(),
        condition: z.string(),
      })
      .nullable(),
  }),
});
export type HomeOverview = z.output<typeof overviewSchema>;

/** Gasto de uma categoria contra o teto dela. */
const categoryBudgetSchema = z.object({
  categoryId: z.string(),
  name: z.string(),
  spent: moneyValueSchema,
  limit: moneyValueSchema,
  usedPct: z.number().int(),
});
export type CategoryBudgetItem = z.output<typeof categoryBudgetSchema>;

const recentTransactionSchema = z.object({
  id: z.uuid(),
  description: z.string(),
  detail: z.string(),
  direction: z.enum(["debit", "credit"]),
  isUnusual: z.boolean(),
  amount: moneyValueSchema.describe("Negativo na saída; o texto leva o sinal"),
});
export type RecentTransaction = z.output<typeof recentTransactionSchema>;

/** `GET /v1/screens/home`: tudo o que o Início mostra, numa chamada. */
export const homeScreenResponseSchema = z.object({
  generatedAt: z.iso.datetime(),
  hasAccounts: z.boolean().describe("false: mostrar os primeiros passos"),
  greeting: z.string(),
  dateLabel: z.string(),
  month: monthLabelsSchema,
  updatedLabel: z.string().nullable(),
  unreadNotifications: z.number().int(),
  summary: summarySchema,
  cashFlow: z.object({ month: cashFlowSchema.nullable(), year: cashFlowSchema.nullable() }),
  pendingItems: z.array(pendingItemSchema).describe("Do mais importante para o menos"),
  overview: overviewSchema,
  categoryBudgets: z.array(categoryBudgetSchema),
  recentTransactions: z.array(recentTransactionSchema),
});
export type HomeScreenResponse = z.output<typeof homeScreenResponseSchema>;
