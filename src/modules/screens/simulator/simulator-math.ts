import { Decimal, type DecimalInput, dec } from "@/shared/finance";
import {
  type RealRate,
  balanceToday,
  growth,
  monthlyRate,
  requiredMonthlyContribution,
  toCents,
} from "@/shared/simulations";

/** Os aportes aparecem arredondados para a dezena de reais. */
const TEN_REAIS_CENTS = 1000;

export interface SavingPlan {
  initialCents: number;
  monthlyCents: number;
  rate: RealRate;
}

export interface PlanPoint {
  month: number;
  projectedCents: number;
  /** Só o que foi depositado, sem rendimento. */
  depositedCents: number;
}

/** Taxa ao mês de uma rentabilidade ao ano (4 vira 0,3274%). */
export function rateFromYearly(yearlyPct: DecimalInput): RealRate {
  return { real: monthlyRate(yearlyPct) };
}

export function rateFromMonthly(monthlyPct: DecimalInput): RealRate {
  return { real: dec(monthlyPct).dividedBy(100) };
}

/** Quanto o plano tem depois de `months` depósitos, no fim de cada mês. */
export function balanceAfter(plan: SavingPlan, months: number): number {
  const { initialCents, monthlyCents, rate } = plan;
  return toCents(
    balanceToday({ initialCents, monthlyContributionCents: monthlyCents, rates: rate }, months),
  );
}

/** Um ponto a cada `step` meses, do começo até `months`. */
export function planPoints(plan: SavingPlan, months: number, step: number): PlanPoint[] {
  const points: PlanPoint[] = [];
  for (let month = 0; month <= months; month += step) {
    points.push({
      month,
      projectedCents: balanceAfter(plan, month),
      depositedCents: plan.initialCents + plan.monthlyCents * month,
    });
  }
  return points;
}

/** Depósito mensal, sem arredondar, para chegar ao alvo; 0 se o valor inicial já chega. */
export function requiredDeposit(input: {
  targetCents: DecimalInput;
  initialCents: number;
  months: number;
  rate: RealRate;
}): Decimal {
  const deposit = requiredMonthlyContribution({
    targetTodayCents: input.targetCents,
    initialCents: input.initialCents,
    months: input.months,
    rates: input.rate,
  });
  if (!deposit) throw new RangeError("o prazo da simulação precisa ser de um mês ou mais");
  return deposit;
}

export function roundToTenReais(cents: DecimalInput): number {
  const tens = dec(cents).dividedBy(TEN_REAIS_CENTS).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return tens.toNumber() * TEN_REAIS_CENTS;
}

/** Para cima, para o plano ainda chegar lá. */
export function ceilToTenReais(cents: DecimalInput): number {
  return dec(cents).dividedBy(TEN_REAIS_CENTS).ceil().toNumber() * TEN_REAIS_CENTS;
}

/** Rentabilidade ao ano equivalente a uma ao mês, com 4 casas ("11.3510"). */
export function monthlyRateToYearlyPct(monthlyPct: DecimalInput): string {
  return growth(rateFromMonthly(monthlyPct).real, 12).minus(1).times(100).toFixed(4);
}
