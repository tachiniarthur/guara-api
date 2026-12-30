import { type RealRate, monthsToReach } from "@/shared/simulations";
import {
  type PlanPoint,
  type SavingPlan,
  balanceAfter,
  ceilToTenReais,
  planPoints,
  requiredDeposit,
} from "./simulator-math";

const SCENARIO_SHIFT_MONTHS = 6;
const ROUND_DEPOSIT_CENTS = 100_000;
export const EXTRA_START_CENTS = 400_000;
const MILESTONE_PERCENTS = [25, 50, 75, 100] as const;

export interface GoalPremises {
  costCents: number;
  months: number;
  savedCents: number;
  /** Rendimento líquido por mês. */
  rate: RealRate;
}

/** Outro jeito de juntar o mesmo valor; `months` é `null` se nunca chega. */
export interface GoalAlternative {
  kind: "round_deposit" | "with_cut" | "extra_start";
  initialCents: number;
  monthlyCents: number;
  months: number | null;
}

export interface GoalPlan {
  depositCents: number;
  points: PlanPoint[];
  finalCents: number;
  depositsCents: number;
  earningsCents: number;
  scenarios: { name: string; months: number; depositCents: number; isCurrent: boolean }[];
  milestones: { percent: number; cents: number; month: number | null }[];
  alternatives: GoalAlternative[];
}

/** `cutSavingsCents`: o que sobraria por mês com o corte sugerido (0 sem gasto para cortar). */
export function planGoal(premises: GoalPremises, cutSavingsCents: number): GoalPlan {
  const { costCents, months, savedCents, rate } = premises;
  const depositCents = depositFor(premises);
  const plan: SavingPlan = { initialCents: savedCents, monthlyCents: depositCents, rate };
  const finalCents = balanceAfter(plan, months);
  const depositsCents = depositCents * months;

  return {
    depositCents,
    points: planPoints(plan, months, 1),
    finalCents,
    depositsCents,
    earningsCents: Math.max(0, finalCents - savedCents - depositsCents),
    scenarios: listScenarios(premises),
    milestones: MILESTONE_PERCENTS.map((percent) => {
      const cents = Math.round((costCents * percent) / 100);
      return { percent, cents, month: monthsUntil(cents, plan) };
    }),
    alternatives: listAlternatives(plan, cutSavingsCents).map((alternative) => ({
      ...alternative,
      months: monthsUntil(costCents, { ...alternative, rate }),
    })),
  };
}

function depositFor({ costCents, months, savedCents, rate }: GoalPremises): number {
  return ceilToTenReais(
    requiredDeposit({ targetCents: costCents, initialCents: savedCents, months, rate }),
  );
}

function listScenarios(premises: GoalPremises): GoalPlan["scenarios"] {
  return [
    { name: "Mais rápido", months: premises.months - SCENARIO_SHIFT_MONTHS, isCurrent: false },
    { name: "Seu plano", months: premises.months, isCurrent: true },
    { name: "Mais leve", months: premises.months + SCENARIO_SHIFT_MONTHS, isCurrent: false },
  ]
    .filter((scenario) => scenario.months > 0)
    .map((scenario) => ({
      ...scenario,
      depositCents: depositFor({ ...premises, months: scenario.months }),
    }));
}

function listAlternatives(
  { initialCents, monthlyCents }: SavingPlan,
  cutSavingsCents: number,
): Omit<GoalAlternative, "months">[] {
  return [
    { kind: "round_deposit", initialCents, monthlyCents: ROUND_DEPOSIT_CENTS },
    ...(cutSavingsCents > 0
      ? [
          {
            kind: "with_cut" as const,
            initialCents,
            monthlyCents: monthlyCents + cutSavingsCents,
          },
        ]
      : []),
    { kind: "extra_start", initialCents: initialCents + EXTRA_START_CENTS, monthlyCents },
  ];
}

function monthsUntil(targetCents: number, plan: SavingPlan): number | null {
  return monthsToReach({
    targetTodayCents: targetCents,
    initialCents: plan.initialCents,
    monthlyContributionCents: plan.monthlyCents,
    rates: plan.rate,
  });
}
