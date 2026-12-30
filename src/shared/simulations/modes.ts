/**
 * Os três modos do simulador: aposentadoria, objetivo com valor e prazo, e cortar um gasto.
 * Cada resultado traz os valores nominais e os de hoje (descontada a inflação) e uma sugestão
 * de meta (`goalSuggestion`: alvo em reais de hoje e nominal, e prazo) para transformar a
 * simulação em meta.
 * TS puro, sem Nest.
 */
import { Decimal, dec } from "../finance";
import {
  type MonthlyRates,
  type Projection,
  annuityPresentFactor,
  growth,
  monthsToReach,
  project,
  requiredMonthlyContribution,
  toCents,
  toNominal,
} from "./projection";

export const SIMULATION_KINDS = ["retirement", "goal", "spending_cut"] as const;
export type SimulationKind = (typeof SIMULATION_KINDS)[number];

/**
 * Alvo para criar uma meta a partir da simulação. A simulação pensa em reais de hoje; a meta
 * guarda o valor nominal na data, convertido na criação (`goalTargetFromSimulation`).
 */
export interface GoalSuggestion {
  targetTodayCents: number;
  /** O alvo de hoje corrigido pela inflação das premissas até o fim do prazo. */
  targetNominalCents: number;
  months: number;
}

/**
 * Prazo em que o dinheiro fica aplicado, para escolher a rentabilidade padrão. Aposentadoria:
 * acumulação e renda juntas (o patrimônio segue rendendo enquanto paga a renda).
 */
export function horizonMonths(
  run:
    | { kind: "retirement"; input: Pick<RetirementInput, "currentAge" | "incomeUntilAge"> }
    | { kind: "goal" | "spending_cut"; input: { months: number } },
): number {
  return run.kind === "retirement"
    ? Math.max(0, (run.input.incomeUntilAge - run.input.currentAge) * 12)
    : run.input.months;
}

/** Aporte necessário: o de hoje e o primeiro e o último em valor nominal (corrigidos). */
export interface RequiredContribution {
  monthlyTodayCents: number;
  firstNominalCents: number;
  lastNominalCents: number;
}

/** Arredonda o aporte necessário para cima: com ele, o alvo é alcançado. */
export function requiredContribution(
  monthlyToday: Decimal,
  rates: MonthlyRates,
  months: number,
): RequiredContribution {
  const monthlyTodayCents = toCents(monthlyToday, Decimal.ROUND_CEIL);
  return {
    monthlyTodayCents,
    firstNominalCents: months === 0 ? 0 : toCents(toNominal(monthlyTodayCents, rates, 1)),
    lastNominalCents: months === 0 ? 0 : toCents(toNominal(monthlyTodayCents, rates, months)),
  };
}

// ---------------------------------------------------------------------------------------------
// Aposentadoria

export interface RetirementInput {
  currentAge: number;
  retirementAge: number;
  /** Até que idade a renda precisa durar. */
  incomeUntilAge: number;
  initialCents: number;
  monthlyContributionCents: number;
  /** Renda mensal desejada, em reais de hoje. */
  desiredMonthlyIncomeCents: number | null;
}

export interface RetirementResult {
  /** Meses até a aposentadoria. */
  months: number;
  /** Meses de renda (da aposentadoria até `incomeUntilAge`). */
  incomeMonths: number;
  accumulation: Projection;
  income: {
    /** Renda mensal que o patrimônio paga até `incomeUntilAge`, zerando no fim. */
    sustainableMonthlyTodayCents: number;
    /** A mesma renda no primeiro mês da aposentadoria, em valor nominal. */
    sustainableMonthlyNominalCents: number;
    /** Renda que só usa o rendimento real e preserva o patrimônio; `null` se ele não rende acima da inflação. */
    perpetualMonthlyTodayCents: number | null;
    perpetualMonthlyNominalCents: number | null;
  };
  desired: {
    monthlyTodayCents: number;
    monthlyNominalCents: number;
    requiredPatrimonyTodayCents: number;
    requiredPatrimonyNominalCents: number;
    /** O que falta no patrimônio projetado (0 se já chega), em valores de hoje. */
    gapTodayCents: number;
    reached: boolean;
    /** Aporte para chegar lá; `null` se já é a idade de aposentar e não chega. */
    requiredContribution: RequiredContribution | null;
  } | null;
  goalSuggestion: GoalSuggestion;
}

export function simulateRetirement(input: RetirementInput, rates: MonthlyRates): RetirementResult {
  const months = (input.retirementAge - input.currentAge) * 12;
  const incomeMonths = (input.incomeUntilAge - input.retirementAge) * 12;
  if (months < 0 || incomeMonths <= 0) throw new RangeError("idades fora de ordem");

  const accumulation = project({
    initialCents: input.initialCents,
    monthlyContributionCents: input.monthlyContributionCents,
    months,
    rates,
  });
  const patrimonyToday = dec(accumulation.finalTodayCents);
  const sustainable = patrimonyToday.dividedBy(annuityPresentFactor(rates.real, incomeMonths));
  const perpetual = rates.real.gt(0) ? patrimonyToday.times(rates.real) : null;

  const desired = desiredIncome(input, accumulation, rates);

  return {
    months,
    incomeMonths,
    accumulation,
    income: {
      sustainableMonthlyTodayCents: toCents(sustainable),
      sustainableMonthlyNominalCents: toCents(toNominal(sustainable, rates, months)),
      perpetualMonthlyTodayCents: perpetual && toCents(perpetual),
      perpetualMonthlyNominalCents: perpetual && toCents(toNominal(perpetual, rates, months)),
    },
    desired,
    goalSuggestion: desired
      ? {
          targetTodayCents: desired.requiredPatrimonyTodayCents,
          targetNominalCents: desired.requiredPatrimonyNominalCents,
          months,
        }
      : {
          targetTodayCents: accumulation.finalTodayCents,
          targetNominalCents: accumulation.finalNominalCents,
          months,
        },
  };
}

/** O patrimônio e o aporte que a renda desejada pede, e o quanto falta para chegar lá. */
function desiredIncome(
  input: RetirementInput,
  accumulation: Projection,
  rates: MonthlyRates,
): RetirementResult["desired"] {
  if (input.desiredMonthlyIncomeCents === null) return null;
  const months = (input.retirementAge - input.currentAge) * 12;
  const incomeMonths = (input.incomeUntilAge - input.retirementAge) * 12;
  const requiredPatrimony = dec(input.desiredMonthlyIncomeCents).times(
    annuityPresentFactor(rates.real, incomeMonths),
  );
  const gap = Decimal.max(requiredPatrimony.minus(accumulation.finalTodayCents), 0);
  const required = requiredMonthlyContribution({
    targetTodayCents: requiredPatrimony,
    initialCents: input.initialCents,
    months,
    rates,
  });
  return {
    monthlyTodayCents: input.desiredMonthlyIncomeCents,
    monthlyNominalCents: toCents(toNominal(input.desiredMonthlyIncomeCents, rates, months)),
    requiredPatrimonyTodayCents: toCents(requiredPatrimony),
    requiredPatrimonyNominalCents: toCents(toNominal(requiredPatrimony, rates, months)),
    gapTodayCents: toCents(gap),
    reached: gap.isZero(),
    requiredContribution: required && requiredContribution(required, rates, months),
  };
}

// ---------------------------------------------------------------------------------------------
// Objetivo com valor e prazo

export interface GoalInput {
  /** Valor do objetivo em reais de hoje (o poder de compra que a pessoa quer ter). */
  targetCents: number;
  months: number;
  initialCents: number;
  /** Aporte que a pessoa pretende fazer, em reais de hoje; `null` = só calcular o necessário. */
  monthlyContributionCents: number | null;
}

export interface GoalResult {
  months: number;
  targetTodayCents: number;
  /** O mesmo objetivo no fim do prazo, corrigido pela inflação. */
  targetNominalCents: number;
  /** O valor inicial sozinho já chega ao objetivo no prazo. */
  alreadyReached: boolean;
  /** `null` se o prazo é zero e o valor inicial não chega. */
  required: (RequiredContribution & { projection: Projection }) | null;
  /** Com o aporte informado: onde chega e em quantos meses alcança o objetivo. */
  withContribution: {
    monthlyTodayCents: number;
    projection: Projection;
    reachesTarget: boolean;
    /** `null` se não alcança em 100 anos. */
    monthsToReach: number | null;
  } | null;
  goalSuggestion: GoalSuggestion;
}

export function simulateGoal(input: GoalInput, rates: MonthlyRates): GoalResult {
  const { months } = input;
  const targetNominalCents = toCents(toNominal(input.targetCents, rates, months));
  const required = requiredMonthlyContribution({
    targetTodayCents: input.targetCents,
    initialCents: input.initialCents,
    months,
    rates,
  });

  return {
    months,
    targetTodayCents: input.targetCents,
    targetNominalCents,
    alreadyReached: required !== null && required.isZero(),
    required: required && projectRequired(input, required, rates),
    withContribution: projectInformed(input, rates),
    goalSuggestion: { targetTodayCents: input.targetCents, targetNominalCents, months },
  };
}

/** O aporte que falta para chegar ao objetivo e a projeção com ele. */
function projectRequired(
  { initialCents, months }: GoalInput,
  required: Decimal,
  rates: MonthlyRates,
): NonNullable<GoalResult["required"]> {
  const contribution = requiredContribution(required, rates, months);
  return {
    ...contribution,
    projection: project({
      initialCents,
      monthlyContributionCents: contribution.monthlyTodayCents,
      months,
      rates,
    }),
  };
}

/** Onde o aporte que a pessoa informou chega. */
function projectInformed(
  { targetCents, initialCents, monthlyContributionCents, months }: GoalInput,
  rates: MonthlyRates,
): GoalResult["withContribution"] {
  if (monthlyContributionCents === null) return null;
  const projection = project({ initialCents, monthlyContributionCents, months, rates });
  return {
    monthlyTodayCents: monthlyContributionCents,
    projection,
    reachesTarget: projection.finalTodayCents >= targetCents,
    monthsToReach: monthsToReach({
      targetTodayCents: targetCents,
      initialCents,
      monthlyContributionCents,
      rates,
    }),
  };
}

// ---------------------------------------------------------------------------------------------
// Cortar um gasto

export interface SpendingCutInput {
  /** Quanto deixa de gastar por mês, em reais de hoje. */
  monthlyAmountCents: number;
  months: number;
}

export interface SpendingCutResult {
  months: number;
  /** O valor economizado aplicado todo mês. */
  invested: Projection;
  /** O mesmo valor guardado sem render: o nominal é a soma, e a inflação come o poder de compra. */
  notInvested: { nominalCents: number; todayCents: number };
  /** Quanto a mais o investimento rende sobre guardar parado, em valores de hoje. */
  differenceTodayCents: number;
  goalSuggestion: GoalSuggestion;
}

export function simulateSpendingCut(
  input: SpendingCutInput,
  rates: MonthlyRates,
): SpendingCutResult {
  const invested = project({
    initialCents: 0,
    monthlyContributionCents: input.monthlyAmountCents,
    months: input.months,
    rates,
  });
  const notInvestedToday = dec(invested.contributedNominalCents).dividedBy(
    growth(rates.inflation, input.months),
  );
  const notInvestedTodayCents = toCents(notInvestedToday);
  return {
    months: input.months,
    invested,
    notInvested: {
      nominalCents: invested.contributedNominalCents,
      todayCents: notInvestedTodayCents,
    },
    differenceTodayCents: invested.finalTodayCents - notInvestedTodayCents,
    goalSuggestion: {
      targetTodayCents: invested.finalTodayCents,
      targetNominalCents: invested.finalNominalCents,
      months: input.months,
    },
  };
}
