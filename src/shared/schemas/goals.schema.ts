import { z } from "zod";
import { centsSchema, percentSchema, signedCentsSchema } from "./common.schema";

export const goalProgressSourceSchema = z.enum(["manual", "positions"]);
export type GoalProgressSource = z.output<typeof goalProgressSourceSchema>;

const name = z.string().trim().min(1).max(80);
const positionIds = z
  .array(z.uuid())
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length, { message: "posição repetida" });

/** Body de `POST /v1/goals`. Com `simulationId`, o que faltar vem da simulação salva. */
export const createGoalRequestSchema = z
  .strictObject({
    name: name.optional().describe("Padrão: o nome da simulação"),
    targetCents: centsSchema
      .min(1)
      .optional()
      .describe(
        "Quanto quer ter na data, em valor nominal. Padrão: o alvo da simulação (em valores de " +
          "hoje) corrigido pela inflação dela até a data",
      ),
    targetDate: z.iso.date().optional().describe("Padrão: hoje + o prazo da simulação"),
    simulationId: z.uuid().optional(),
    progressSource: goalProgressSourceSchema
      .default("manual")
      .describe("manual: valor informado; positions: soma das posições vinculadas"),
    currentAmountCents: centsSchema.optional().describe("Só com progressSource=manual"),
    positionIds: positionIds.optional().describe("Só com progressSource=positions"),
  })
  .refine(
    (body) =>
      body.simulationId !== undefined ||
      (body.name !== undefined && body.targetCents !== undefined && body.targetDate !== undefined),
    { message: "informe name, targetCents e targetDate, ou simulationId" },
  );
export type CreateGoalRequest = z.output<typeof createGoalRequestSchema>;

/** Body de `PATCH /v1/goals/:id`. */
export const updateGoalRequestSchema = z
  .strictObject({
    name: name.optional(),
    targetCents: centsSchema.min(1).optional(),
    targetDate: z.iso.date().optional(),
    progressSource: goalProgressSourceSchema.optional(),
    currentAmountCents: centsSchema.nullable().optional().describe("null apaga o valor informado"),
    positionIds: positionIds.optional().describe("Troca a lista inteira"),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "nada para alterar" });
export type UpdateGoalRequest = z.output<typeof updateGoalRequestSchema>;

export const goalIdParamSchema = z.object({ id: z.uuid() });

export const goalSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  targetCents: signedCentsSchema.describe("Valor nominal na data"),
  targetDate: z.iso.date(),
  targetTodayCents: signedCentsSchema
    .nullable()
    .describe("O alvo em valores de hoje, pela inflação padrão; null sem taxa de inflação"),
  simulationId: z.uuid().nullable(),
  progressSource: goalProgressSourceSchema,
  currentAmountCents: signedCentsSchema.nullable().describe("Valor informado (progresso manual)"),
  currentAmountDate: z.iso.date().nullable(),
  positionIds: z.array(z.uuid()),
  progress: z.object({
    currentCents: signedCentsSchema
      .nullable()
      .describe("null: sem valor informado ou posições sem valor"),
    pct: percentSchema.nullable().describe("% do alvo"),
    remainingCents: signedCentsSchema.nullable(),
    achieved: z.boolean().nullable(),
    monthsLeft: z.number().int(),
    unvaluedPositions: z.number().int(),
    requiredContribution: z
      .object({
        monthlyTodayCents: signedCentsSchema,
        firstNominalCents: signedCentsSchema,
        lastNominalCents: signedCentsSchema,
      })
      .nullable()
      .describe(
        "Estimativa do aporte mensal até a data, pelas premissas padrão; null sem taxa, sem " +
          "valor atual ou com o prazo vencido",
      ),
  }),
  assumptions: z
    .object({
      annualReturnPct: z.string(),
      annualInflationPct: z.string(),
      annualReturnSource: z.enum(["cdi", "long_term_real"]),
      annualReturnReason: z.string(),
    })
    .nullable()
    .describe("Premissas padrão (pelo prazo da meta) do alvo de hoje e do aporte estimado"),
  fromSimulation: z
    .object({
      targetTodayCents: signedCentsSchema.describe("Alvo da simulação, em valores de hoje"),
      annualInflationPct: z.string().describe("Inflação das premissas salvas na simulação"),
      months: z.number().int().describe("Meses de hoje até a data da meta, na criação"),
      targetNominalCents: signedCentsSchema.describe(
        "O alvo de hoje corrigido até a data: o targetCents",
      ),
    })
    .nullable()
    .describe(
      "Como o alvo veio da simulação; null quando o valor foi informado ou depois de mudar o " +
        "valor ou a data",
    ),
  disclaimer: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Goal = z.output<typeof goalSchema>;

export const goalListResponseSchema = z.object({ data: z.array(goalSchema) });
export type GoalListResponse = z.output<typeof goalListResponseSchema>;
