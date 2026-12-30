import { z } from "zod";
import { categoryIdSchema, MAX_SPENDING_CENTS } from "../common.schema";
import { budgetStatusSchema } from "../budgets.schema";
import { labeledValueSchema, moneyValueSchema, monthLabelsSchema } from "./formatted.schema";

const budgetMarkSchema = z.object({
  percent: z.number().int().describe("Onde fica na barra do teto (80 ou 100)"),
  label: z.string().describe('"800" ou "teto 1.000"'),
  amount: moneyValueSchema,
  isReached: z.boolean().describe("O aviso já foi enviado no mês"),
});

/** Teto de uma categoria no mês, como a barra de progresso mostra. */
export const budgetProgressSchema = z.object({
  id: z.string(),
  categoryId: z.string(),
  categoryName: z.string(),
  spent: moneyValueSchema.describe("Sem centavos"),
  limit: moneyValueSchema.describe("Sem centavos"),
  usedPct: z.number(),
  status: budgetStatusSchema,
  statusLabel: z.string().describe('"80% · atenção"'),
  marks: z.array(budgetMarkSchema),
});
export type BudgetProgress = z.output<typeof budgetProgressSchema>;

/** Situação na página de tetos: perto a partir de 70%, estourado depois do limite. */
const budgetSituationSchema = z.enum(["on_track", "near_limit", "exceeded"]);
export type BudgetSituation = z.output<typeof budgetSituationSchema>;

export const budgetRowSchema = budgetProgressSchema.extend({
  situation: budgetSituationSchema,
  exactSpent: moneyValueSchema,
  exactLimit: moneyValueSchema,
  summary: z.string().describe('"74% · Faltam R$ 258,00 · no ritmo atual, fecha perto de R$ 960"'),
});
export type BudgetRow = z.output<typeof budgetRowSchema>;

/** `GET /v1/screens/budgets`: os tetos do mês atual. */
export const budgetsScreenResponseSchema = z.object({
  month: monthLabelsSchema,
  restartLabel: z.string().describe('Quando os tetos recomeçam ("1º de dezembro")'),
  summary: z.object({
    activeCountLabel: z.string().describe('"3 tetos ativos"'),
    spent: moneyValueSchema,
    limit: moneyValueSchema,
    usedPct: z.number(),
    note: z.string(),
  }),
  items: z.array(budgetRowSchema),
  tightest: z
    .object({ categoryId: z.string(), categoryName: z.string(), text: z.string() })
    .nullable()
    .describe("O teto mais apertado, entre os que já pedem atenção"),
  previousMonths: z
    .array(
      z.object({ month: z.string(), name: z.string(), note: z.string(), hasExceeded: z.boolean() }),
    )
    .describe("Os dois meses anteriores que o plano mostra"),
});
export type BudgetsScreenResponse = z.output<typeof budgetsScreenResponseSchema>;

/** `GET /v1/screens/budgets/:id`: um teto, com histórico, avisos e os lançamentos que contaram. */
export const budgetDetailScreenResponseSchema = z.object({
  month: monthLabelsSchema,
  budget: budgetRowSchema,
  highlight: z.object({
    usedPctLabel: z.string(),
    remaining: moneyValueSchema,
    projected: moneyValueSchema
      .nullable()
      .describe("Fechamento no ritmo atual, quando fica dentro do teto"),
  }),
  history: z.object({
    subtitle: z.string(),
    footnote: z.string(),
    description: z.string().describe("O gráfico em palavras, para leitores de tela"),
    months: z.array(
      z.object({
        month: z.string(),
        label: z.string(),
        spentCents: z.number().int(),
        spentLabel: z.string(),
        isOverLimit: z.boolean(),
      }),
    ),
  }),
  notices: z.array(z.object({ title: z.string(), detail: z.string(), isSent: z.boolean() })),
  countedTransactions: z.object({
    countLabel: z.string().describe('"12 em novembro"'),
    items: z.array(
      z.object({
        id: z.uuid(),
        description: z.string(),
        detail: z.string(),
        amount: moneyValueSchema,
      }),
    ),
  }),
});
export type BudgetDetailScreenResponse = z.output<typeof budgetDetailScreenResponseSchema>;

/** `GET /v1/screens/budgets/options`: as categorias de gasto que ainda não têm teto. */
export const budgetOptionsScreenResponseSchema = z.object({
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type BudgetOptionsScreenResponse = z.output<typeof budgetOptionsScreenResponseSchema>;

export const budgetPreviewQuerySchema = z.object({
  categoryId: categoryIdSchema,
  limitCents: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_SPENDING_CENTS)
    .optional()
    .describe("O teto que a pessoa está digitando; sem ele, só o histórico"),
});
export type BudgetPreviewQuery = z.output<typeof budgetPreviewQuerySchema>;

/** `GET /v1/screens/budgets/preview`: como o teto ficaria com os gastos da categoria. */
export const budgetPreviewScreenResponseSchema = z.object({
  averageHint: z.string().nullable().describe('"Sua média nos últimos 3 meses: R$ 910"'),
  progress: z
    .object({
      spent: moneyValueSchema.describe("Sem centavos"),
      limit: moneyValueSchema.describe("Sem centavos"),
      usedPct: z.number(),
      usedPctLabel: z.string().describe('"74%"'),
      status: budgetStatusSchema,
      marks: z.array(budgetMarkSchema),
      note: z.string().describe("Os avisos que a pessoa vai receber"),
    })
    .nullable()
    .describe("null sem `limitCents`"),
  history: z.object({
    title: z.string().describe('"Alimentação nos últimos 6 meses"'),
    note: z.string().nullable().describe("Os meses que teriam passado; null sem `limitCents`"),
    footnote: z.string().describe('"*novembro até o dia 23"'),
    description: z.string().describe("O gráfico em palavras, para leitores de tela"),
    averageCents: z.number().int().nullable(),
    limitCents: z.number().int().nullable(),
    months: z.array(
      z.object({
        month: z.string(),
        label: z.string(),
        spentCents: z.number().int(),
        spentLabel: z.string(),
        isOverLimit: z.boolean(),
        isCurrent: z.boolean(),
      }),
    ),
    average: labeledValueSchema,
    largest: labeledValueSchema,
    overLimit: labeledValueSchema,
  }),
});
export type BudgetPreviewScreenResponse = z.output<typeof budgetPreviewScreenResponseSchema>;
