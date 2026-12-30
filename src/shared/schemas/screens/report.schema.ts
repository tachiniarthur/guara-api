import { z } from "zod";
import { cursorPaginationQuerySchema } from "../pagination.schema";
import {
  labeledValueSchema,
  moneyValueSchema,
  percentValueSchema,
  textPartSchema,
} from "./formatted.schema";
import { transactionRowSchema } from "./transactions.schema";

export const reportPeriodIdSchema = z
  .enum(["7d", "month", "3m", "12m"])
  .describe("Últimos 7 dias, mês atual, 3 ou 12 meses (com o atual)");
export type ReportPeriodId = z.output<typeof reportPeriodIdSchema>;

export const reportScreenQuerySchema = z.object({
  period: reportPeriodIdSchema.default("month"),
});
export type ReportScreenQuery = z.output<typeof reportScreenQuerySchema>;

const reportPeriodSchema = z.object({
  id: reportPeriodIdSchema,
  from: z.iso.date(),
  to: z.iso.date(),
  rangeLabel: z.string().describe('"1 a 23 de novembro"'),
  scopeLabel: z.string().describe('"todos os bancos"'),
});

const reportTotalsSchema = z.object({
  income: moneyValueSchema,
  spent: moneyValueSchema,
  leftover: labeledValueSchema.extend({
    isNegative: z.boolean(),
    note: z.string().nullable().describe('"28% do que entrou"'),
  }),
});

const reportBreakdownItemSchema = z.object({
  label: z.string(),
  spent: moneyValueSchema,
  share: percentValueSchema,
  isOther: z.boolean().describe("A soma das categorias menores"),
});
export type ReportBreakdownItem = z.output<typeof reportBreakdownItemSchema>;

const balancePointSchema = z.object({
  title: z.string().describe('"Hoje, dia 23", "5 nov", "Novembro 2026"'),
  balance: moneyValueSchema,
});

const reportBalanceSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  stats: z.object({
    start: labeledValueSchema,
    today: labeledValueSchema,
    outlook: labeledValueSchema.describe("A previsão do fim do mês, ou a sobra média"),
  }),
  points: z.array(balancePointSchema).describe("Um por dia ou por mês do período"),
  projection: z
    .array(balancePointSchema)
    .describe("Os dias que faltam no mês, sem novas entradas; vazio sem previsão"),
  events: z
    .array(
      z.object({
        pointIndex: z.number().int(),
        label: z.string(),
        kind: z.enum(["income", "expense"]),
      }),
    )
    .describe("As 2 maiores entradas e a maior saída"),
  axis: z.array(
    z.object({ pointIndex: z.number().int(), label: z.string(), isToday: z.boolean() }),
  ),
  description: z.string().describe("O gráfico em texto"),
  projectionNote: z.string().nullable(),
  conclusion: z.array(textPartSchema),
});
export type ReportBalance = z.output<typeof reportBalanceSchema>;

const reportFlowSchema = z.object({
  title: z.string().describe('"Entradas e saídas por semana"'),
  subtitle: z.string(),
  shortSubtitle: z.string(),
  mostExpensive: labeledValueSchema.describe('"Semana mais cara": "15 a 21 nov"'),
  groups: z.array(
    z.object({
      label: z.string().describe('"15 a 21 nov"'),
      shortLabel: z.string().describe('"15–21"'),
      isPartial: z.boolean().describe("Ainda em andamento"),
      income: moneyValueSchema,
      spent: moneyValueSchema,
    }),
  ),
  description: z.string().describe("O gráfico em texto"),
  partialNote: z.string().nullable().describe('"semana em andamento"'),
  conclusion: z.array(textPartSchema),
});
export type ReportFlow = z.output<typeof reportFlowSchema>;

/** Contra o período anterior: `same` quando a diferença é pequena, `new` quando não havia nada. */
const reportTrendSchema = z.enum(["up", "down", "same", "new"]);
export type ReportTrend = z.output<typeof reportTrendSchema>;

const reportComparisonSchema = z.object({
  title: z.string().describe('"Comparado com outubro"'),
  categories: z.array(
    z.object({
      name: z.string(),
      detail: z.string(),
      changeLabel: z.string().describe('"+12%", "novo", "igual"'),
      trend: reportTrendSchema,
    }),
  ),
  sameDay: z
    .object({
      caption: z.string().describe('"Até o dia 23, em cada mês"'),
      currentMonth: z.string(),
      previousMonth: z.string(),
      income: z.object({
        changeLabel: z.string(),
        trend: reportTrendSchema,
        current: moneyValueSchema,
        previous: moneyValueSchema,
      }),
      spent: z.object({
        changeLabel: z.string(),
        trend: reportTrendSchema,
        current: moneyValueSchema,
        previous: moneyValueSchema,
      }),
    })
    .nullable()
    .describe("null quando o plano não mostra o mês anterior"),
  conclusion: z.array(textPartSchema),
});
export type ReportComparison = z.output<typeof reportComparisonSchema>;

const reportEntrySchema = transactionRowSchema
  .omit({ detail: true, shortDetail: true })
  .extend({ detail: z.string().describe('"Banco Dev crédito · 02:14 · Eletrônicos"') });
export type ReportEntry = z.output<typeof reportEntrySchema>;

const reportMovementSchema = reportEntrySchema.extend({
  dateLabel: z.string().describe('"23 nov"'),
  detail: z.string().describe('"Banco Dev crédito · 02:14"'),
});
export type ReportMovement = z.output<typeof reportMovementSchema>;

/** `GET /v1/screens/report`: o relatório de um período, com todos os bancos. */
export const reportScreenResponseSchema = z.object({
  hasMovements: z.boolean().describe("false: mostrar o estado sem movimentos"),
  period: reportPeriodSchema,
  canExport: z.boolean().describe("O plano inclui a exportação"),
  totals: reportTotalsSchema,
  breakdown: z.array(reportBreakdownItemSchema).describe("Para onde foi o que saiu"),
  balance: reportBalanceSchema,
  flow: reportFlowSchema,
  movements: z.object({
    items: z.array(reportMovementSchema).describe("Os que mais mexeram no saldo, do mais recente"),
    linkLabel: z.string().describe('"Ver 118 lançamentos"'),
  }),
  comparison: reportComparisonSchema,
});
export type ReportScreenResponse = z.output<typeof reportScreenResponseSchema>;

/** `GET /v1/screens/report/timeline`: o resumo acima da linha do tempo. */
export const reportTimelineResponseSchema = z.object({
  period: reportPeriodSchema,
  start: labeledValueSchema.describe('"Começou o mês"'),
  income: moneyValueSchema.describe("O texto leva o sinal"),
  spent: moneyValueSchema.describe("O texto leva o sinal"),
  today: moneyValueSchema,
  hasDailyBalance: z.boolean().describe("false nos períodos por mês"),
  canExport: z.boolean().describe("O plano inclui a exportação"),
});
export type ReportTimelineResponse = z.output<typeof reportTimelineResponseSchema>;

export const reportTimelineDaysQuerySchema = reportScreenQuerySchema.extend({
  kind: z
    .enum(["all", "income", "expense", "unusual"])
    .default("all")
    .describe("unusual: compras fora do padrão ainda sem resposta"),
  cursor: cursorPaginationQuerySchema.shape.cursor,
});
export type ReportTimelineDaysQuery = z.output<typeof reportTimelineDaysQuerySchema>;

/** `GET /v1/screens/report/timeline/days`: os lançamentos do período por dia, em páginas. */
export const reportTimelineDaysResponseSchema = z.object({
  days: z.array(
    z.object({
      date: z.iso.date(),
      title: z.string().describe('"23 nov · seg"'),
      closingBalance: moneyValueSchema
        .nullable()
        .describe("Saldo no fim do dia; null nos períodos por mês"),
      items: z.array(reportEntrySchema),
    }),
  ),
  nextCursor: z.string().nullable(),
});
export type ReportTimelineDaysResponse = z.output<typeof reportTimelineDaysResponseSchema>;
