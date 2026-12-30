import { RETIREMENT_DEFAULTS } from "@/config/simulations.config";
import { type Decimal, dec } from "@/shared/finance";
import { monthsToReach } from "@/shared/simulations";
import type { SimulatorContext } from "./simulator-context";
import {
  type PlanPoint,
  type SavingPlan,
  balanceAfter,
  planPoints,
  rateFromYearly,
  requiredDeposit,
  roundToTenReais,
} from "./simulator-math";

const LATER_YEARS = 5;
const LOWER_INCOME_CENTS = 200_000;
export const EXTRA_START_CENTS = 2_000_000;
const BOLDER_RETURN_POINTS = 1;
/** Etapas do caminho; só as abaixo da meta aparecem. */
const WEALTH_STEPS = [
  { cents: 50_000_000, note: "primeiro meio milhão" },
  { cents: 100_000_000, note: "primeiro milhão" },
  { cents: 200_000_000, note: "metade do caminho em valor" },
] as const;

export interface RetirementPremises {
  years: number;
  /** Renda desejada por mês, em valores de hoje. */
  monthlyIncomeCents: number;
  /** % ao ano acima da inflação. */
  realReturnPct: number;
  /** % do patrimônio usada por ano. */
  withdrawalPct: number;
  /** O que já está investido (com os imóveis, se entrarem). */
  initialCents: number;
}

export interface RetirementAlternative {
  kind: "later" | "lower_income" | "extra_start" | "bolder";
  premises: RetirementPremises;
  depositCents: number;
}

export interface RetirementPlan {
  goalCents: number;
  depositCents: number;
  points: PlanPoint[];
  finalCents: number;
  contributedCents: number;
  earningsCents: number;
  /** `month`: em quantos meses chega; `null` se não chega no prazo. */
  milestones: { cents: number; note: string | null; month: number | null }[];
  alternatives: RetirementAlternative[];
}

/** Patrimônio que sustenta a renda usando `withdrawalPct` dele por ano. */
export function wealthForIncome({
  monthlyIncomeCents,
  withdrawalPct,
}: Pick<RetirementPremises, "monthlyIncomeCents" | "withdrawalPct">): Decimal {
  return dec(monthlyIncomeCents).times(12).dividedBy(dec(withdrawalPct).dividedBy(100));
}

/** Quanto guardar por mês com as premissas iniciais do simulador de aposentadoria. */
export function defaultRetirementDeposit({
  realReturnPct,
  investedCents,
}: Pick<SimulatorContext, "realReturnPct" | "investedCents">): number {
  return depositFor({ ...RETIREMENT_DEFAULTS, realReturnPct, initialCents: investedCents });
}

export function planRetirement(premises: RetirementPremises): RetirementPlan {
  const { years, initialCents } = premises;
  const months = years * 12;
  const goal = wealthForIncome(premises);
  const depositCents = depositFor(premises);
  const rate = rateFromYearly(premises.realReturnPct);
  const plan: SavingPlan = { initialCents, monthlyCents: depositCents, rate };
  const finalCents = balanceAfter(plan, months);
  const contributedCents = initialCents + depositCents * months;

  const monthsUntil = (cents: number) => {
    const month = monthsToReach({
      targetTodayCents: cents,
      initialCents,
      monthlyContributionCents: depositCents,
      rates: rate,
    });
    return month === null || month > months ? null : month;
  };

  return {
    goalCents: goal.round().toNumber(),
    depositCents,
    points: planPoints(plan, months, 12),
    finalCents,
    contributedCents,
    earningsCents: Math.max(0, finalCents - contributedCents),
    milestones: [
      ...WEALTH_STEPS.filter((step) => goal.gt(step.cents)).map((step) => ({
        ...step,
        month: monthsUntil(step.cents),
      })),
      { cents: goal.round().toNumber(), note: null, month: months },
    ],
    alternatives: listAlternatives(premises),
  };
}

/** Quanto junta e que renda dá quem deposita só `monthlyCents`. */
export function projectSaving(premises: RetirementPremises, monthlyCents: number) {
  const { initialCents, realReturnPct, withdrawalPct, years } = premises;
  const plan = { initialCents, monthlyCents, rate: rateFromYearly(realReturnPct) };
  const finalCents = balanceAfter(plan, years * 12);
  const yearlyIncome = dec(finalCents).times(withdrawalPct).dividedBy(100);
  return { finalCents, monthlyIncomeCents: yearlyIncome.dividedBy(12).round().toNumber() };
}

function depositFor(premises: RetirementPremises): number {
  return roundToTenReais(
    requiredDeposit({
      targetCents: wealthForIncome(premises),
      initialCents: premises.initialCents,
      months: premises.years * 12,
      rate: rateFromYearly(premises.realReturnPct),
    }),
  );
}

function listAlternatives(premises: RetirementPremises): RetirementAlternative[] {
  const lowerIncomeCents = premises.monthlyIncomeCents - LOWER_INCOME_CENTS;
  const changes: { kind: RetirementAlternative["kind"]; change: Partial<RetirementPremises> }[] = [
    { kind: "later", change: { years: premises.years + LATER_YEARS } },
    // Com a renda já no mínimo, não há renda menor para oferecer.
    ...(lowerIncomeCents > 0
      ? [{ kind: "lower_income" as const, change: { monthlyIncomeCents: lowerIncomeCents } }]
      : []),
    { kind: "extra_start", change: { initialCents: premises.initialCents + EXTRA_START_CENTS } },
    { kind: "bolder", change: { realReturnPct: premises.realReturnPct + BOLDER_RETURN_POINTS } },
  ];
  return changes.map(({ kind, change }) => {
    const changed = { ...premises, ...change };
    return { kind, premises: changed, depositCents: depositFor(changed) };
  });
}
