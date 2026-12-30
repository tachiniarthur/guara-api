import { z } from "zod";
import { dec } from "../finance/decimal";
import { MAX_SIMULATION_MONTHS } from "../simulations/projection";
import {
  categoryIdSchema,
  centsSchema,
  percentSchema,
  positiveCentsSchema,
  signedCentsSchema,
} from "./common.schema";

export const simulationKindSchema = z.enum(["retirement", "goal", "spending_cut"]);

const ANNUAL_PCT = /^-?\d{1,3}(\.\d{1,4})?$/;

/** Taxa em % ao ano, texto decimal ("13.65", "-2"). */
const annualPct = (min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(ANNUAL_PCT, { message: 'use uma porcentagem ao ano em texto, com ponto (ex.: "13.65")' })
    // O zod roda o refine mesmo com o regex falhando; texto fora do formato fica só com o erro
    // do regex.
    .refine((value) => !ANNUAL_PCT.test(value) || (dec(value).gte(min) && dec(value).lte(max)), {
      message: `use um valor entre ${min}% e ${max}% ao ano`,
    });

const months = z.number().int().min(0).max(MAX_SIMULATION_MONTHS);
const age = z.number().int().min(0).max(120);

export const assumptionsInputSchema = z
  .strictObject({
    annualReturnPct: annualPct(-90, 100)
      .optional()
      .describe("Rentabilidade nominal esperada. Padrão: CDI anualizado atual"),
    annualInflationPct: annualPct(-50, 100)
      .optional()
      .describe("Inflação esperada. Padrão: IPCA acumulado em 12 meses"),
  })
  .optional();

export const retirementInputSchema = z
  .strictObject({
    currentAge: age,
    retirementAge: age,
    incomeUntilAge: age.default(90).describe("Até que idade a renda precisa durar. Padrão: 90"),
    initialCents: centsSchema
      .optional()
      .describe("Patrimônio de hoje. Padrão: o valor investido da carteira"),
    monthlyContributionCents: centsSchema
      .default(0)
      .describe("Aporte mensal em reais de hoje, corrigido pela inflação"),
    desiredMonthlyIncomeCents: positiveCentsSchema
      .optional()
      .describe("Renda mensal desejada na aposentadoria, em reais de hoje"),
  })
  .refine((input) => input.retirementAge >= input.currentAge, {
    path: ["retirementAge"],
    message: "a idade de aposentadoria não pode ser menor que a idade atual",
  })
  .refine((input) => input.incomeUntilAge > input.retirementAge, {
    path: ["incomeUntilAge"],
    message: "a renda precisa durar até uma idade maior que a de aposentadoria",
  });

export const goalInputSchema = z.strictObject({
  targetCents: positiveCentsSchema.describe("Valor do objetivo em reais de hoje"),
  months: months.describe("Prazo em meses"),
  initialCents: centsSchema.default(0).describe("Quanto já tem guardado para o objetivo"),
  monthlyContributionCents: centsSchema
    .optional()
    .describe("Aporte que pretende fazer, em reais de hoje. Sem ele, só o aporte necessário"),
});

/** De onde vem o valor do corte: a média de uma categoria ou o valor de uma assinatura. */
export const spendingCutSourceSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("category"),
    categoryId: categoryIdSchema,
  }),
  z.strictObject({ type: z.literal("subscription"), subscriptionId: z.uuid() }),
]);
export type SpendingCutSource = z.output<typeof spendingCutSourceSchema>;

export const spendingCutInputSchema = z.strictObject({
  monthlyAmountCents: positiveCentsSchema
    .optional()
    .describe("Quanto deixa de gastar por mês, em reais de hoje. Sem ele, envie `source`"),
  source: spendingCutSourceSchema
    .optional()
    .describe("O valor vem dos seus gastos: média dos 3 meses da categoria ou a assinatura"),
  months: months.describe("Por quanto tempo"),
  description: z.string().trim().min(1).max(80).optional().describe('Ex.: "delivery"'),
});

const runVariants = <T extends z.ZodRawShape>(extra: T) =>
  z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("retirement"),
      input: retirementInputSchema,
      assumptions: assumptionsInputSchema,
      ...extra,
    }),
    z.strictObject({
      kind: z.literal("goal"),
      input: goalInputSchema,
      assumptions: assumptionsInputSchema,
      ...extra,
    }),
    z.strictObject({
      kind: z.literal("spending_cut"),
      input: spendingCutInputSchema,
      assumptions: assumptionsInputSchema,
      ...extra,
    }),
  ]);

/** Body de `POST /v1/simulations/run`: calcula sem salvar. */
export const runSimulationRequestSchema = runVariants({});
export type RunSimulationRequest = z.output<typeof runSimulationRequestSchema>;

/** Body de `POST /v1/simulations`: calcula e salva. */
export const createSimulationRequestSchema = runVariants({
  name: z.string().trim().min(1).max(80),
});
export type CreateSimulationRequest = z.output<typeof createSimulationRequestSchema>;

export const updateSimulationRequestSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
});
export type UpdateSimulationRequest = z.output<typeof updateSimulationRequestSchema>;

export const simulationIdParamSchema = z.object({ id: z.uuid() });

// ---------------------------------------------------------------------------------------------
// Respostas

export const referenceRateSchema = z.object({
  pct: z.string().nullable().describe("% ao ano; null se nunca houve valor"),
  referenceDate: z.iso.date().nullable().describe("Data do dado na fonte"),
  syncedAt: z.iso.datetime().nullable(),
  stale: z
    .boolean()
    .nullable()
    .describe("O último valor salvo é antigo: a fonte falhou nas últimas atualizações"),
});

export const referenceRatesSchema = z.object({
  cdi: referenceRateSchema.describe("CDI ao ano (252 dias úteis), do CDI diário da Brapi"),
  selicTarget: referenceRateSchema.describe("Meta da Selic (Brapi, série selic)"),
  ipca12m: referenceRateSchema.describe("IPCA acumulado em 12 meses (Brapi, série ipca12m)"),
});

export const resolvedAssumptionsSchema = z.object({
  annualReturnPct: z.string(),
  annualInflationPct: z.string(),
  annualRealReturnPct: percentSchema.describe("Rentabilidade acima da inflação"),
  annualReturnSource: z
    .enum(["user", "cdi", "long_term_real"])
    .describe(
      "user: informada; cdi: CDI atual (prazo até shortHorizonMaxMonths); long_term_real: taxa " +
        "real de longo prazo somada à inflação (prazo maior)",
    ),
  annualInflationSource: z.enum(["user", "ipca_12m"]),
  /** Data da taxa de referência usada (null quando o valor não veio do CDI ou do IPCA). */
  annualReturnReferenceDate: z.iso.date().nullable(),
  annualInflationReferenceDate: z.iso.date().nullable(),
  horizonMonths: z
    .number()
    .int()
    .describe("Prazo que escolhe a rentabilidade padrão (aposentadoria: acumulação e renda)"),
  shortHorizonMaxMonths: z.number().int().describe("Até este prazo, o padrão é o CDI"),
  longTermRealReturnPct: z
    .string()
    .nullable()
    .describe("Taxa real de longo prazo usada; null quando a rentabilidade veio de outra fonte"),
  annualReturnReason: z.string().describe("Qual rentabilidade foi usada e por quê"),
  annualInflationReason: z.string(),
  summary: z.string(),
});
export type ResolvedAssumptionsView = z.output<typeof resolvedAssumptionsSchema>;

const projectionSchema = z.object({
  months: z.number().int(),
  finalNominalCents: signedCentsSchema,
  finalTodayCents: signedCentsSchema.describe("Em valores de hoje (descontada a inflação)"),
  contributedNominalCents: signedCentsSchema,
  contributedTodayCents: signedCentsSchema,
  earningsNominalCents: signedCentsSchema,
  earningsTodayCents: signedCentsSchema,
  points: z.array(
    z.object({
      month: z.number().int(),
      nominalCents: signedCentsSchema,
      todayCents: signedCentsSchema,
      contributedTodayCents: signedCentsSchema,
    }),
  ),
});

const requiredContributionSchema = z.object({
  monthlyTodayCents: signedCentsSchema,
  firstNominalCents: signedCentsSchema.describe("Primeiro aporte, já corrigido pela inflação"),
  lastNominalCents: signedCentsSchema.describe("Último aporte, já corrigido pela inflação"),
});

const goalSuggestionSchema = z.object({
  targetTodayCents: signedCentsSchema.describe("Alvo para criar uma meta, em valores de hoje"),
  targetNominalCents: signedCentsSchema.describe(
    "O mesmo alvo corrigido pela inflação até o fim do prazo",
  ),
  months: z.number().int(),
});

const retirementResultSchema = z.object({
  months: z.number().int(),
  incomeMonths: z.number().int(),
  accumulation: projectionSchema,
  income: z.object({
    sustainableMonthlyTodayCents: signedCentsSchema,
    sustainableMonthlyNominalCents: signedCentsSchema,
    perpetualMonthlyTodayCents: signedCentsSchema.nullable(),
    perpetualMonthlyNominalCents: signedCentsSchema.nullable(),
  }),
  desired: z
    .object({
      monthlyTodayCents: signedCentsSchema,
      monthlyNominalCents: signedCentsSchema,
      requiredPatrimonyTodayCents: signedCentsSchema,
      requiredPatrimonyNominalCents: signedCentsSchema,
      gapTodayCents: signedCentsSchema,
      reached: z.boolean(),
      requiredContribution: requiredContributionSchema.nullable(),
    })
    .nullable(),
  goalSuggestion: goalSuggestionSchema,
});

const goalResultSchema = z.object({
  months: z.number().int(),
  targetTodayCents: signedCentsSchema,
  targetNominalCents: signedCentsSchema,
  alreadyReached: z.boolean(),
  required: requiredContributionSchema.extend({ projection: projectionSchema }).nullable(),
  withContribution: z
    .object({
      monthlyTodayCents: signedCentsSchema,
      projection: projectionSchema,
      reachesTarget: z.boolean(),
      monthsToReach: z.number().int().nullable(),
    })
    .nullable(),
  goalSuggestion: goalSuggestionSchema,
});

const spendingCutResultSchema = z.object({
  months: z.number().int(),
  invested: projectionSchema,
  notInvested: z.object({ nominalCents: signedCentsSchema, todayCents: signedCentsSchema }),
  differenceTodayCents: signedCentsSchema,
  goalSuggestion: goalSuggestionSchema,
});

const runCommon = {
  assumptions: resolvedAssumptionsSchema,
  summary: z.string().describe("Resumo em pt-BR, sempre como estimativa"),
  disclaimer: z.string(),
};

const resolvedRetirementInputSchema = z.object({
  currentAge: z.number().int(),
  retirementAge: z.number().int(),
  incomeUntilAge: z.number().int(),
  initialCents: signedCentsSchema,
  initialSource: z.enum(["user", "portfolio"]),
  monthlyContributionCents: signedCentsSchema,
  desiredMonthlyIncomeCents: signedCentsSchema.nullable(),
});
const resolvedGoalInputSchema = z.object({
  targetCents: signedCentsSchema,
  months: z.number().int(),
  initialCents: signedCentsSchema,
  monthlyContributionCents: signedCentsSchema.nullable(),
});
const resolvedSpendingCutInputSchema = z.object({
  monthlyAmountCents: signedCentsSchema,
  months: z.number().int(),
  description: z.string().nullable(),
  source: z
    .object({
      type: z.enum(["category", "subscription"]),
      id: z.string(),
      label: z.string(),
    })
    .nullable()
    .describe("De onde veio o valor; null = informado à mão"),
});

const runResultVariants = <T extends z.ZodRawShape>(extra: T) =>
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("retirement"),
      input: resolvedRetirementInputSchema,
      result: retirementResultSchema,
      ...runCommon,
      ...extra,
    }),
    z.object({
      kind: z.literal("goal"),
      input: resolvedGoalInputSchema,
      result: goalResultSchema,
      ...runCommon,
      ...extra,
    }),
    z.object({
      kind: z.literal("spending_cut"),
      input: resolvedSpendingCutInputSchema,
      result: spendingCutResultSchema,
      sourceNote: z.string().describe("De onde virá o valor do gasto no futuro"),
      ...runCommon,
      ...extra,
    }),
  ]);

/** Resposta de `POST /v1/simulations/run`. */
export const simulationRunSchema = runResultVariants({});
export type SimulationRun = z.output<typeof simulationRunSchema>;
export type RetirementResolvedInput = z.output<typeof resolvedRetirementInputSchema>;
export type GoalResolvedInput = z.output<typeof resolvedGoalInputSchema>;
export type SpendingCutResolvedInput = z.output<typeof resolvedSpendingCutInputSchema>;

/** Simulação salva: o mesmo cálculo, refeito na leitura com a entrada e as premissas salvas. */
export const savedSimulationSchema = runResultVariants({
  id: z.uuid(),
  name: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type SavedSimulation = z.output<typeof savedSimulationSchema>;

export const simulationListResponseSchema = z.object({ data: z.array(savedSimulationSchema) });
export type SimulationListResponse = z.output<typeof simulationListResponseSchema>;

/** `GET /v1/simulations/defaults`: o que o front usa para preencher o formulário. */
export const simulationDefaultsResponseSchema = z.object({
  assumptions: z
    .object({
      annualReturnPct: z.string().nullable().describe("CDI anualizado; null se nunca houve valor"),
      annualInflationPct: z.string().nullable().describe("IPCA de 12 meses; null se nunca houve"),
      annualRealReturnPct: percentSchema.nullable(),
    })
    .describe("Padrão para prazos até returnByHorizon.shortHorizonMaxMonths"),
  returnByHorizon: z
    .object({
      shortHorizonMaxMonths: z.number().int(),
      longTermRealReturnPct: z.string().describe("Taxa real de longo prazo, % ao ano"),
      longTermAnnualReturnPct: z
        .string()
        .nullable()
        .describe("Ela somada ao IPCA de 12 meses; null sem IPCA"),
    })
    .describe(
      "Rentabilidade padrão por prazo: até shortHorizonMaxMonths, o CDI atual; acima, a taxa " +
        "real de longo prazo somada à inflação",
    ),
  referenceRates: referenceRatesSchema,
  portfolio: z.object({
    investedCents: signedCentsSchema.describe(
      "Valor investido hoje (padrão do valor inicial da aposentadoria)",
    ),
    unvaluedPositions: z.number().int(),
  }),
  maxMonths: z.number().int(),
  disclaimer: z.string(),
});
export type SimulationDefaultsResponse = z.output<typeof simulationDefaultsResponseSchema>;

/** `GET /v1/simulations/spending-suggestions`: gastos do usuário para o modo de corte. */
export const spendingSuggestionsResponseSchema = z.object({
  hasAccounts: z.boolean(),
  categories: z
    .array(
      z.object({
        categoryId: z.string(),
        name: z.string(),
        monthlyAverageCents: signedCentsSchema,
      }),
    )
    .describe("Maiores categorias pela média dos 3 meses anteriores"),
  subscriptions: z
    .array(
      z.object({
        subscriptionId: z.uuid(),
        name: z.string(),
        monthlyAmountCents: signedCentsSchema,
      }),
    )
    .describe("Assinaturas ativas, da mais cara à mais barata (por mês)"),
});
export type SpendingSuggestionsResponse = z.output<typeof spendingSuggestionsResponseSchema>;
