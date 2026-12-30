import { z } from "zod";
import { goalProgressSourceSchema } from "../goals.schema";
import { moneyValueSchema } from "./formatted.schema";

const goalStatusSchema = z
  .enum(["in_progress", "achieved", "overdue"])
  .describe("overdue: a data passou sem a meta ser atingida");

const goalFormSchema = z
  .object({
    name: z.string(),
    targetCents: z.number().int(),
    targetDate: z.iso.date(),
    progressSource: goalProgressSourceSchema,
    currentAmountCents: z.number().int().nullable(),
    positionIds: z.array(z.uuid()),
  })
  .describe("Os valores de agora, para preencher a correção");

/** Uma meta, na lista e na página dela: a mesma forma, para a página abrir com a da lista. */
export const goalScreenResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  source: goalProgressSourceSchema,
  sourceLabel: z.string().describe('"Valor informado por você" ou as posições da carteira'),
  status: goalStatusSchema,
  statusLabel: z.string(),
  saved: moneyValueSchema.describe("Sem centavos"),
  target: moneyValueSchema.describe("Valor nominal na data, sem centavos"),
  remaining: moneyValueSchema,
  progressPct: z.number().int().min(0).max(100),
  monthlyLabel: z.string().describe('"R$ 850/mês", "meta atingida" ou "—"'),
  dueLabel: z.string().describe('"até jun/2027"'),
  targetDateLabel: z.string().describe('"30/06/2027"'),
  timeLeftLabel: z.string().describe('"faltam 7 meses"'),
  targetToday: moneyValueSchema.nullable().describe("O alvo em valores de hoje; null sem inflação"),
  milestones: z.array(
    z.object({ percent: z.number().int(), title: z.string(), isReached: z.boolean() }),
  ),
  positions: z.array(z.object({ id: z.uuid(), name: z.string(), value: moneyValueSchema })),
  unvaluedPositionsNote: z.string().nullable(),
  assumptions: z.array(z.object({ label: z.string(), value: z.string() })),
  assumptionsReason: z.string().nullable(),
  disclaimer: z.string(),
  createdLabel: z.string(),
  form: goalFormSchema,
});
export type GoalScreenResponse = z.output<typeof goalScreenResponseSchema>;

/** `GET /v1/screens/goals`: as metas, o resumo e quanto do plano já está em uso. */
export const goalsScreenResponseSchema = z.object({
  goals: z.array(goalScreenResponseSchema),
  summary: z.object({
    saved: moneyValueSchema,
    plannedMonthlyLabel: z.string(),
    plannedMonthlyNote: z.string(),
    monthBalance: moneyValueSchema.describe("O que sobrou no mês atual"),
    monthBalanceNote: z.string(),
    tip: z.string(),
  }),
  usage: z.object({
    label: z.string().describe('"2 de 4 metas do plano"; "2 metas" sem limite'),
    canCreate: z.boolean(),
    limitNote: z.string().nullable().describe("Só quando o plano está cheio"),
  }),
});
export type GoalsScreenResponse = z.output<typeof goalsScreenResponseSchema>;

/** `GET /v1/screens/goals/position-options`: as posições que podem contar para uma meta. */
export const goalPositionOptionsResponseSchema = z.object({
  data: z.array(z.object({ id: z.uuid(), label: z.string(), value: moneyValueSchema })),
});
export type GoalPositionOptionsResponse = z.output<typeof goalPositionOptionsResponseSchema>;

/** Query de `GET /v1/screens/goals/preview`: o que a pessoa já preencheu da meta nova. */
export const goalPreviewQuerySchema = z.object({
  targetCents: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  targetDate: z.iso.date(),
  currentAmountCents: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  positionIds: z
    .string()
    .transform((ids) => ids.split(","))
    .pipe(z.array(z.uuid()).max(100))
    .optional()
    .describe("Ids separados por vírgula; com eles, o guardado é a soma das posições"),
});
export type GoalPreviewQuery = z.output<typeof goalPreviewQuerySchema>;

/** Conta simples, sem rendimento; a meta criada traz a estimativa com rendimento e inflação. */
export const goalPreviewResponseSchema = z.object({
  remaining: moneyValueSchema,
  monthsLabel: z.string().describe('"7 meses"'),
  monthly: moneyValueSchema,
});
export type GoalPreviewResponse = z.output<typeof goalPreviewResponseSchema>;
