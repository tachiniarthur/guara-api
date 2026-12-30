import { z } from "zod";
import { monthKeySchema, percentSchema, signedCentsSchema } from "./common.schema";
import { cursorPageSchema, cursorPaginationQuerySchema } from "./pagination.schema";

/** Lançamento como as rotas de gastos mostram (sem campos internos do provedor). */
export const spendingTransactionSchema = z.object({
  id: z.uuid(),
  accountId: z.uuid(),
  occurredOn: z.iso.date(),
  occurredAt: z.iso.datetime().nullable(),
  amountCents: signedCentsSchema.describe("Sempre positivo; o sentido vem de `direction`"),
  direction: z.enum(["debit", "credit"]),
  kind: z.enum([
    "purchase",
    "transfer_own",
    "card_bill_payment",
    "refund",
    "fee",
    "income",
    "other",
  ]),
  description: z.string(),
  merchantName: z.string().nullable(),
  categoryId: z.string().nullable(),
  categorySource: z.enum(["rule", "provider", "keyword", "manual"]).nullable(),
});
export type SpendingTransaction = z.output<typeof spendingTransactionSchema>;

export const spendingMonthQuerySchema = z.object({
  month: monthKeySchema.optional().describe("Padrão: o mês atual (São Paulo)"),
});
export type SpendingMonthQuery = z.output<typeof spendingMonthQuerySchema>;

/** `GET /v1/insights/spending/daily`: entradas e saídas de cada dia do mês, para o gráfico. */
export const spendingDailyResponseSchema = z.object({
  hasAccounts: z.boolean(),
  month: monthKeySchema,
  daysInMonth: z.number().int(),
  /** Último dia com dado: hoje no mês atual, o último dia num mês fechado. */
  throughDay: z.number().int(),
  days: z
    .array(
      z.object({
        day: z.number().int().describe("1 a 31"),
        incomeCents: signedCentsSchema,
        spentCents: signedCentsSchema.describe("Gasto do dia menos estornos (pode ser negativo)"),
      }),
    )
    .describe("Do dia 1 até `throughDay`, um por dia (zerado sem lançamento). Vazio sem conta"),
});
export type SpendingDailyResponse = z.output<typeof spendingDailyResponseSchema>;

/** `GET /v1/insights/spending`: para onde foi o dinheiro no mês. */
export const spendingSummaryResponseSchema = z.object({
  month: monthKeySchema,
  /** `false` sem nenhuma conta conectada: os totais vêm `null`, não zero. */
  hasAccounts: z.boolean(),
  spentCents: signedCentsSchema
    .nullable()
    .describe("Compras, tarifas e outros débitos, menos estornos"),
  incomeCents: signedCentsSchema.nullable(),
  balanceCents: signedCentsSchema.nullable().describe("Receita − gasto"),
  categories: z.array(
    z.object({
      categoryId: z.string().nullable().describe("null = sem categoria"),
      name: z.string(),
      spentCents: signedCentsSchema,
      count: z.number().int(),
      sharePct: percentSchema.nullable().describe("Parte do gasto do mês"),
      averageCents: signedCentsSchema
        .nullable()
        .describe("Média dos 3 meses anteriores; null sem esse histórico"),
      changePct: percentSchema.nullable().describe("Contra a média dos 3 meses anteriores"),
      subcategories: z.array(
        z.object({ categoryId: z.string(), name: z.string(), spentCents: signedCentsSchema }),
      ),
    }),
  ),
  topMerchants: z.array(
    z.object({
      merchantKey: z.string(),
      merchantName: z.string(),
      spentCents: signedCentsSchema,
      count: z.number().int(),
    }),
  ),
});
export type SpendingSummaryResponse = z.output<typeof spendingSummaryResponseSchema>;

export const spendingMonthlyQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(24).default(12),
});
export type SpendingMonthlyQuery = z.output<typeof spendingMonthlyQuerySchema>;

/** `GET /v1/insights/spending/monthly`: gasto e receita mês a mês, do mais antigo ao atual. */
export const spendingMonthlyResponseSchema = z.object({
  hasAccounts: z.boolean(),
  months: z.array(
    z.object({
      month: monthKeySchema,
      spentCents: signedCentsSchema.nullable(),
      incomeCents: signedCentsSchema.nullable(),
      balanceCents: signedCentsSchema.nullable(),
    }),
  ),
});
export type SpendingMonthlyResponse = z.output<typeof spendingMonthlyResponseSchema>;

export const spendingCategoryParamSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z][a-z_]*$/)
    .describe("Id da categoria, ou `uncategorized` para os sem categoria"),
});

export const spendingCategoryQuerySchema = cursorPaginationQuerySchema.extend(
  spendingMonthQuerySchema.shape,
);
export type SpendingCategoryQuery = z.output<typeof spendingCategoryQuerySchema>;

/** `GET /v1/insights/spending/categories/:id`: os lançamentos da categoria no mês. */
export const spendingCategoryResponseSchema = z.object({
  categoryId: z.string().nullable(),
  name: z.string(),
  month: monthKeySchema,
  spentCents: signedCentsSchema.nullable().describe("null sem conta conectada"),
  transactions: cursorPageSchema(spendingTransactionSchema),
});
export type SpendingCategoryResponse = z.output<typeof spendingCategoryResponseSchema>;
