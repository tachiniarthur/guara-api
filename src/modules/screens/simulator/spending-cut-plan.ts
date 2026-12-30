import { roundToWholeUnits } from "@/shared/format";
import {
  type PlanPoint,
  type SavingPlan,
  balanceAfter,
  planPoints,
  rateFromYearly,
  roundToTenReais,
} from "./simulator-math";

/** A projeção do corte é de 10 anos. */
export const CUT_PROJECTION_YEARS = 10;
const HORIZON_YEARS = [1, 5, 10, 25] as const;
const LIGHT_PERCENT = 30;
const MEDIUM_PERCENT = 50;

export interface SpendingCutPremises {
  /** O gasto de hoje, por mês. */
  monthlyCents: number;
  /** Quanto cortar, de 1 a 100. */
  percent: number;
  /** % ao ano acima da inflação. */
  realReturnPct: number;
}

export interface SpendingCutPlan {
  savingsCents: number;
  /** O teto que sobra para o gasto. */
  limitCents: number;
  yearlyCents: number;
  finalCents: number;
  points: PlanPoint[];
  scenarios: {
    name: string;
    percent: number;
    savingsCents: number;
    limitCents: number;
    isCurrent: boolean;
  }[];
  horizons: { years: number; savedCents: number; valueCents: number }[];
  /** Avisos do teto, na metade e em três quartos dele. */
  warningCents: [number, number];
}

/** Quanto se economiza por mês, em reais inteiros. */
export function cutSavings(monthlyCents: number, percent: number): number {
  return roundToWholeUnits((monthlyCents * percent) / 100);
}

export function planSpendingCut(premises: SpendingCutPremises): SpendingCutPlan {
  const { monthlyCents, percent, realReturnPct } = premises;
  const savingsCents = cutSavings(monthlyCents, percent);
  const limitCents = monthlyCents - savingsCents;
  const plan: SavingPlan = {
    initialCents: 0,
    monthlyCents: savingsCents,
    rate: rateFromYearly(realReturnPct),
  };

  return {
    savingsCents,
    limitCents,
    yearlyCents: savingsCents * 12,
    finalCents: balanceAfter(plan, CUT_PROJECTION_YEARS * 12),
    points: planPoints(plan, CUT_PROJECTION_YEARS * 12, 12),
    scenarios: [
      { name: "Corte leve", percent: LIGHT_PERCENT, isCurrent: false },
      { name: "Corte médio", percent: MEDIUM_PERCENT, isCurrent: false },
      { name: "Seu corte", percent, isCurrent: true },
    ].map((scenario) => {
      const savings = cutSavings(monthlyCents, scenario.percent);
      return { ...scenario, savingsCents: savings, limitCents: monthlyCents - savings };
    }),
    horizons: HORIZON_YEARS.map((years) => ({
      years,
      savedCents: savingsCents * 12 * years,
      valueCents: balanceAfter(plan, years * 12),
    })),
    warningCents: [roundToTenReais(limitCents / 2), roundToTenReais(limitCents * 0.75)],
  };
}
