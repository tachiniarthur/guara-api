import { z } from "zod";
import { cursorPaginationQuerySchema } from "../pagination.schema";
import { moneyValueSchema, monthLabelsSchema } from "./formatted.schema";
import { categorySpendingSchema } from "./spending.schema";

export const transactionRowSchema = z.object({
  id: z.uuid(),
  description: z.string(),
  detail: z.string().describe('"02:14 · Banco Dev crédito · Eletrônicos"'),
  shortDetail: z.string().describe("Como `detail`, sem a categoria"),
  direction: z.enum(["debit", "credit"]),
  isUnusual: z.boolean(),
  amount: moneyValueSchema.describe("Negativo na saída; o texto leva o sinal"),
});
export type TransactionRow = z.output<typeof transactionRowSchema>;

const transactionDaySchema = z.object({
  date: z.iso.date(),
  title: z.string().describe('"Hoje · 5 de novembro"'),
  total: moneyValueSchema.describe("Entradas menos saídas do dia; o texto leva o sinal"),
  items: z.array(transactionRowSchema),
});
export type TransactionDay = z.output<typeof transactionDaySchema>;

/** `GET /v1/screens/transactions`: o resumo do mês atual ao lado da lista de lançamentos. */
export const transactionsScreenResponseSchema = z.object({
  hasTransactions: z.boolean().describe("false: mostrar o estado sem lançamentos"),
  month: monthLabelsSchema,
  caption: z.string().describe('"12 gastos em novembro · Banco Dev"'),
  banks: z.array(z.string()),
  income: moneyValueSchema,
  spent: moneyValueSchema,
  balanceLabel: z.string().describe('"Sobrou R$ 420 até agora."'),
  topCategories: z.array(categorySpendingSchema),
  otherCategoriesSpent: moneyValueSchema,
  unusualNotice: z.string().nullable(),
});
export type TransactionsScreenResponse = z.output<typeof transactionsScreenResponseSchema>;

/** Busca e filtro da lista do mês atual. */
export const transactionDaysQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .describe("Trecho da descrição, do estabelecimento ou da categoria"),
  bank: z.string().trim().min(1).max(120).optional().describe("Nome do banco"),
  cursor: cursorPaginationQuerySchema.shape.cursor,
});
export type TransactionDaysQuery = z.output<typeof transactionDaysQuerySchema>;

/**
 * `GET /v1/screens/transactions/days`: os lançamentos do mês atual por dia, em páginas. Um dia
 * pode continuar na página seguinte; o total dele é sempre o do dia inteiro.
 */
export const transactionDaysResponseSchema = z.object({
  days: z.array(transactionDaySchema),
  nextCursor: z.string().nullable(),
});
export type TransactionDaysResponse = z.output<typeof transactionDaysResponseSchema>;

/** `GET /v1/screens/transactions/:id`: um lançamento com os detalhes do banco. */
export const transactionDetailScreenResponseSchema = z.object({
  id: z.uuid(),
  description: z.string(),
  direction: z.enum(["debit", "credit"]),
  isUnusual: z.boolean(),
  amount: moneyValueSchema,
  summary: z.string().describe('"Quinta, 05/11/2026 · 08:40 · Banco Dev crédito"'),
  details: z.array(z.object({ label: z.string(), value: z.string() })),
  categoryId: z.string().nullable().describe("A categoria de cima; null sem categoria"),
  categoryOptions: z.array(z.object({ id: z.string(), name: z.string() })),
  pendingAnomalyId: z.uuid().nullable().describe('Pergunta "foi você?" ainda sem resposta'),
  noBudgetNote: z.string().nullable(),
});
export type TransactionDetailScreenResponse = z.output<
  typeof transactionDetailScreenResponseSchema
>;

/** `GET /v1/screens/spending/categories/:id`: uma categoria no mês. */
export const categoryScreenResponseSchema = z.object({
  categoryId: z.string(),
  name: z.string(),
  month: monthLabelsSchema,
  caption: z.string().describe('"Alimentação em novembro · 12 lançamentos"'),
  transactionCountLabel: z.string(),
  total: moneyValueSchema,
  shareLabel: z.string().describe('"23% das saídas"'),
  change: z
    .object({ label: z.string(), isIncrease: z.boolean(), reference: z.string() })
    .nullable()
    .describe("Contra a média dos 3 meses anteriores; null sem esse histórico"),
  budget: z
    .object({
      limitLabel: z.string(),
      statusLabel: z.string(),
      usedPct: z.number(),
      reachedMarks: z.array(z.number().int()),
      note: z.string(),
    })
    .nullable(),
  subcategories: z.array(
    z.object({
      name: z.string(),
      countLabel: z.string(),
      shareLabel: z.string(),
      spent: moneyValueSchema,
    }),
  ),
  days: z.array(transactionDaySchema),
});
export type CategoryScreenResponse = z.output<typeof categoryScreenResponseSchema>;
