import { z } from "zod";
import { simulationKindSchema } from "../simulations.schema";
import {
  labeledValueSchema,
  moneyValueSchema,
  percentValueSchema,
  textPartSchema,
} from "./formatted.schema";

/** Limites de segurança das premissas: bem acima dos controles, só para a conta caber. */
const MAX_PREMISE_CENTS = 1_000_000_000_000;
const MAX_NAME_LENGTH = 80;

const premiseCents = z.coerce.number().int().min(0).max(MAX_PREMISE_CENTS);
const yearlyPercent = z.coerce.number().min(0).max(30);

// ---------------------------------------------------------------------------------------------
// Premissas: o que não vier usa o número da pessoa

export const RETIREMENT_INCLUDES = ["private_pension", "social_security", "properties"] as const;

/** Query de `GET /v1/screens/simulator/retirement`. */
export const retirementSimulatorQuerySchema = z.object({
  years: z.coerce.number().int().min(1).max(60).optional(),
  monthlyIncomeCents: premiseCents.optional().describe("Renda desejada, em valores de hoje"),
  investedCents: premiseCents.optional().describe("Padrão: o valor da carteira"),
  realReturnPct: yearlyPercent.optional().describe("% ao ano acima da inflação"),
  withdrawalPct: z.coerce.number().min(0.1).max(30).optional().describe("% do patrimônio por ano"),
  includes: z
    .string()
    .transform((ids) => ids.split(",").filter(Boolean))
    .pipe(z.array(z.enum(RETIREMENT_INCLUDES)))
    .default([])
    .describe("O que entra na conta, separado por vírgula"),
});
export type RetirementSimulatorQuery = z.output<typeof retirementSimulatorQuerySchema>;

export const SAVINGS_PLACE_IDS = ["cdb", "treasury", "bank_pot"] as const;

/** Query de `GET /v1/screens/simulator/goal`. */
export const goalSimulatorQuerySchema = z.object({
  name: z.string().trim().max(MAX_NAME_LENGTH).optional().describe("Vazio: sem nome"),
  costCents: premiseCents.min(1).optional(),
  months: z.coerce.number().int().min(1).max(600).optional(),
  savedCents: premiseCents.optional(),
  placeId: z.enum(SAVINGS_PLACE_IDS).optional(),
});
export type GoalSimulatorQuery = z.output<typeof goalSimulatorQuerySchema>;

/** Query de `GET /v1/screens/simulator/spending-cut`. */
export const spendingCutSimulatorQuerySchema = z.object({
  sourceId: z.string().max(MAX_NAME_LENGTH).optional().describe("Um dos `controls.source.options`"),
  percent: z.coerce.number().int().min(1).max(100).optional(),
  realReturnPct: yearlyPercent.optional(),
  destinationId: z.string().max(MAX_NAME_LENGTH).optional(),
});
export type SpendingCutSimulatorQuery = z.output<typeof spendingCutSimulatorQuerySchema>;

// ---------------------------------------------------------------------------------------------
// Peças da resposta

const rangeControlSchema = z
  .object({
    value: z.number(),
    min: z.number(),
    max: z.number(),
    step: z.number(),
    hint: z.string(),
  })
  .describe("Dinheiro em centavos; taxas em pontos percentuais");
export type RangeControl = z.output<typeof rangeControlSchema>;

const moneyControlSchema = z.object({ cents: z.number().int(), hint: z.string() });
const choiceControlSchema = z.object({
  options: z.array(z.object({ id: z.string(), label: z.string() })),
  selectedIds: z.array(z.string()),
});

const chartSchema = z.object({
  description: z.string(),
  points: z.array(
    z.object({ label: z.string(), projected: moneyValueSchema, deposited: moneyValueSchema }),
  ),
  goal: z.object({ cents: z.number().int(), label: z.string() }).nullable(),
  ticks: z.array(z.object({ pointIndex: z.number().int(), label: z.string() })),
});

const resultSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  monthlyLabel: z.string().describe('"Aporte mensal necessário"'),
  monthly: moneyValueSchema,
  detail: z.array(textPartSchema),
  emptyMessage: z.string().nullable().describe("Sem histórico para simular; `chart` vem null"),
  chart: chartSchema.nullable(),
  scenarios: z.array(
    z.object({ name: z.string(), detail: z.string(), value: z.string(), isCurrent: z.boolean() }),
  ),
  disclaimer: z.string(),
});

const rowToneSchema = z.enum(["neutral", "positive", "negative", "info", "highlight", "muted"]);
export type RowTone = z.output<typeof rowToneSchema>;

const headingShape = { title: z.string(), subtitle: z.string() };

const rowsSectionSchema = z.object({
  ...headingShape,
  rows: z.array(
    z.object({
      title: z.string(),
      detail: z.string().nullable(),
      value: z.string(),
      tone: rowToneSchema,
    }),
  ),
  tip: z.array(textPartSchema).nullable(),
});
export type RowsSection = z.output<typeof rowsSectionSchema>;

const timelineSectionSchema = z.object({
  ...headingShape,
  items: z.array(
    z.object({ when: z.string(), title: z.string(), note: z.string(), isDone: z.boolean() }),
  ),
});
export type TimelineSection = z.output<typeof timelineSectionSchema>;

const compositionSectionSchema = z.object({
  ...headingShape,
  slices: z.array(
    z.object({
      id: z.enum(["saved", "deposits", "earnings"]),
      label: z.string(),
      amount: moneyValueSchema,
      share: percentValueSchema,
    }),
  ),
  tip: z.array(textPartSchema),
});
export type CompositionSection = z.output<typeof compositionSectionSchema>;

const saveSchema = z.object({
  name: z.string(),
  value: z.string().describe('"R$ 1.310/mês"'),
  summary: z.string(),
});

const saveAssumptionsSchema = z
  .object({ annualReturnPct: z.string(), annualInflationPct: z.string() })
  .describe("As taxas desta tela, para a conta salva dar o mesmo valor");

const simulationShape = {
  summary: z.array(labeledValueSchema),
  result: resultSchema,
  questions: z.array(z.string()).describe("Perguntas prontas para o assistente"),
};

const goalDraftSchema = z
  .object({
    name: z.string(),
    targetCents: z.number().int(),
    targetDate: z.iso.date(),
    currentAmountCents: z.number().int(),
  })
  .describe("Para preencher a meta nova");

// ---------------------------------------------------------------------------------------------
// Respostas

/** `GET /v1/screens/simulator/retirement`. */
export const retirementSimulatorResponseSchema = z.object({
  controls: z.object({
    years: rangeControlSchema,
    monthlyIncome: rangeControlSchema,
    invested: moneyControlSchema,
    realReturn: rangeControlSchema,
    withdrawal: rangeControlSchema,
    includes: choiceControlSchema,
    includesNote: z.string(),
  }),
  ...simulationShape,
  milestones: timelineSectionSchema,
  composition: compositionSectionSchema,
  alternatives: rowsSectionSchema,
  budget: rowsSectionSchema,
  save: saveSchema,
  goalDraft: goalDraftSchema,
});
export type RetirementSimulatorResponse = z.output<typeof retirementSimulatorResponseSchema>;

/** `GET /v1/screens/simulator/goal`. */
export const goalSimulatorResponseSchema = z.object({
  controls: z.object({
    name: z.string(),
    cost: rangeControlSchema,
    months: rangeControlSchema,
    saved: moneyControlSchema,
    place: choiceControlSchema,
    placeNote: z.string(),
  }),
  ...simulationShape,
  milestones: timelineSectionSchema,
  composition: compositionSectionSchema,
  alternatives: rowsSectionSchema,
  goals: rowsSectionSchema,
  save: saveSchema.extend({
    request: z
      .object({
        kind: z.literal("goal"),
        name: z.string(),
        input: z.object({
          targetCents: z.number().int(),
          months: z.number().int(),
          initialCents: z.number().int(),
          monthlyContributionCents: z.number().int(),
        }),
        assumptions: saveAssumptionsSchema,
      })
      .describe("Corpo de POST /v1/simulations"),
  }),
  goalDraft: goalDraftSchema,
});
export type GoalSimulatorResponse = z.output<typeof goalSimulatorResponseSchema>;

/** `GET /v1/screens/simulator/spending-cut`. */
export const spendingCutSimulatorResponseSchema = z.object({
  controls: z.object({
    source: choiceControlSchema,
    sourceTip: z.array(textPartSchema),
    percent: rangeControlSchema,
    realReturn: rangeControlSchema,
    destination: choiceControlSchema,
  }),
  ...simulationShape,
  horizons: rowsSectionSchema,
  goalEffects: rowsSectionSchema,
  otherCuts: rowsSectionSchema,
  howItWorks: timelineSectionSchema,
  save: saveSchema.extend({
    request: z
      .object({
        kind: z.literal("spending_cut"),
        name: z.string(),
        input: z.object({
          monthlyAmountCents: z.number().int(),
          months: z.number().int(),
          description: z.string(),
        }),
        assumptions: saveAssumptionsSchema,
      })
      .nullable()
      .describe("Corpo de POST /v1/simulations; null sem economia para salvar"),
  }),
  budgetDraft: z
    .object({
      label: z.string().describe('"Criar teto de R$ 78"'),
      categoryId: z.string().nullable().describe("null quando o gasto é uma assinatura"),
      limitCents: z.number().int(),
    })
    .nullable()
    .describe("Para preencher o teto novo; null sem histórico"),
});
export type SpendingCutSimulatorResponse = z.output<typeof spendingCutSimulatorResponseSchema>;

/** `GET /v1/screens/simulator/saved`: as simulações salvas na conta. */
export const savedSimulationsScreenResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.uuid(),
      kind: simulationKindSchema,
      kindLabel: z.string(),
      ...saveSchema.shape,
      savedLabel: z.string().describe('"Salva em 16/11/2026"'),
    }),
  ),
});
export type SavedSimulationsScreenResponse = z.output<typeof savedSimulationsScreenResponseSchema>;
