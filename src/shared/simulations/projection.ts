/**
 * Base do simulador, em decimal (TS puro, sem Nest). Convenções:
 * - capitalização mensal: taxa anual vira mensal por (1 + a)^(1/12) − 1;
 * - a conta é feita em valores de hoje, com a taxa real (rentabilidade acima da inflação):
 *   (1 + real) = (1 + nominal) ÷ (1 + inflação). O valor nominal (o que vai aparecer no
 *   extrato) é o de hoje × (1 + inflação)^meses;
 * - aporte no fim de cada mês, com o valor informado em reais de hoje: ele é corrigido pela
 *   inflação todo mês (o aporte do mês k vale aporte × (1 + inflação)^k em valor nominal);
 * - centavos inteiros só no fim, com arredondamento bancário.
 */
import type DecimalJs from "decimal.js";
import { Decimal, type DecimalInput, dec, percentToFraction, toPercentString } from "../finance";

/** Prazo máximo da simulação: 100 anos. */
export const MAX_SIMULATION_MONTHS = 1200;
/** Maior resultado que cabe em centavos sem perder precisão no JSON (≈ R$ 90 trilhões). */
export const MAX_RESULT_CENTS = Number.MAX_SAFE_INTEGER;

/** O resultado passou de `MAX_RESULT_CENTS`: premissas fora da realidade. */
export class SimulationRangeError extends Error {
  constructor() {
    super("o resultado da simulação passa do limite");
    this.name = "SimulationRangeError";
  }
}

/** Premissas em % ao ano, como texto decimal ("13.65"). */
export interface Assumptions {
  /** Rentabilidade nominal esperada. */
  annualReturnPct: string;
  /** Inflação esperada. */
  annualInflationPct: string;
}

export interface MonthlyRates {
  nominal: Decimal;
  inflation: Decimal;
  /** Rentabilidade acima da inflação, ao mês. Zero exato quando rentabilidade = inflação. */
  real: Decimal;
}

/** Só a taxa real: o que basta para contas em valores de hoje. */
export type RealRate = Pick<MonthlyRates, "real">;

const ONE = new Decimal(1);
const TWELFTH = ONE.dividedBy(12);

function annualGrowth(annualPct: DecimalInput): Decimal {
  const growth = percentToFraction(annualPct).plus(1);
  if (growth.lte(0)) throw new RangeError("a taxa anual precisa ser maior que -100%");
  return growth;
}

/** Taxa ao mês equivalente a uma taxa anual: (1 + a)^(1/12) − 1. */
export function monthlyRate(annualPct: DecimalInput): Decimal {
  return annualGrowth(annualPct).pow(TWELFTH).minus(1);
}

export function monthlyRates(assumptions: Assumptions): MonthlyRates {
  const nominal = annualGrowth(assumptions.annualReturnPct);
  const inflation = annualGrowth(assumptions.annualInflationPct);
  return {
    nominal: monthlyRate(assumptions.annualReturnPct),
    inflation: monthlyRate(assumptions.annualInflationPct),
    real: nominal.dividedBy(inflation).pow(TWELFTH).minus(1),
  };
}

/** Rentabilidade real ao ano, em % com 2 casas ("8.68"). */
export function annualRealReturnPct(assumptions: Assumptions): string {
  const real = annualGrowth(assumptions.annualReturnPct)
    .dividedBy(annualGrowth(assumptions.annualInflationPct))
    .minus(1);
  return toPercentString(real);
}

/** (1 + r)^n. */
export function growth(rate: Decimal, months: number): Decimal {
  return rate.plus(1).pow(months);
}

/** Valor futuro de `months` aportes de 1 no fim de cada mês: ((1 + r)^n − 1) ÷ r; n com r = 0. */
export function annuityFutureFactor(rate: Decimal, months: number): Decimal {
  return rate.isZero() ? new Decimal(months) : growth(rate, months).minus(1).dividedBy(rate);
}

/** Valor presente de `months` retiradas de 1 no fim de cada mês: (1 − (1 + r)^−n) ÷ r. */
export function annuityPresentFactor(rate: Decimal, months: number): Decimal {
  return rate.isZero() ? new Decimal(months) : ONE.minus(growth(rate, -months)).dividedBy(rate);
}

/** Centavos inteiros (meio para o par). Passou do limite: `SimulationRangeError`. */
export function toCents(
  value: Decimal,
  rounding: DecimalJs.Rounding = Decimal.ROUND_HALF_EVEN,
): number {
  const cents = value.toDecimalPlaces(0, rounding);
  if (!cents.isFinite() || cents.abs().gt(MAX_RESULT_CENTS)) throw new SimulationRangeError();
  return cents.toNumber();
}

/** Valor de hoje levado para daqui a `months` meses pela inflação (o valor nominal). */
export function toNominal(todayCents: DecimalInput, rates: MonthlyRates, months: number): Decimal {
  return dec(todayCents).times(growth(rates.inflation, months));
}

export interface ProjectionPoint {
  month: number;
  nominalCents: number;
  todayCents: number;
  /** Soma do que foi aplicado até aqui, em valores de hoje. */
  contributedTodayCents: number;
}

export interface Projection {
  months: number;
  finalNominalCents: number;
  finalTodayCents: number;
  contributedNominalCents: number;
  contributedTodayCents: number;
  earningsNominalCents: number;
  earningsTodayCents: number;
  /** Um ponto a cada 12 meses (a partir do mês 0) e o último mês, para gráfico. */
  points: ProjectionPoint[];
}

export interface ProjectionInput {
  initialCents: number;
  /** Aporte mensal em reais de hoje (corrigido pela inflação a cada mês). */
  monthlyContributionCents: DecimalInput;
  months: number;
  rates: MonthlyRates;
}

/** Saldo em valores de hoje depois de `month` meses: P(1 + r)^k + aporte × fator. */
export function balanceToday(
  input: Pick<ProjectionInput, "initialCents" | "monthlyContributionCents"> & { rates: RealRate },
  month: number,
): Decimal {
  return dec(input.initialCents)
    .times(growth(input.rates.real, month))
    .plus(dec(input.monthlyContributionCents).times(annuityFutureFactor(input.rates.real, month)));
}

/** Patrimônio acumulado com o valor inicial e os aportes, nominal e em valores de hoje. */
export function project(input: ProjectionInput): Projection {
  const { months, rates } = input;
  const contribution = dec(input.monthlyContributionCents);
  const finalToday = balanceToday(input, months);
  const finalNominal = finalToday.times(growth(rates.inflation, months));
  const contributedToday = dec(input.initialCents).plus(contribution.times(months));
  // Σ aporte × (1 + i)^k, k = 1..n = aporte × (1 + i) × fator(i, n).
  const contributedNominal = dec(input.initialCents).plus(
    contribution.times(rates.inflation.plus(1)).times(annuityFutureFactor(rates.inflation, months)),
  );

  const marks: number[] = [];
  for (let month = 0; month < months; month += 12) marks.push(month);
  marks.push(months);
  const points = marks.map((month) => {
    const today = balanceToday(input, month);
    return {
      month,
      nominalCents: toCents(today.times(growth(rates.inflation, month))),
      todayCents: toCents(today),
      contributedTodayCents: toCents(dec(input.initialCents).plus(contribution.times(month))),
    };
  });

  return {
    months,
    finalNominalCents: toCents(finalNominal),
    finalTodayCents: toCents(finalToday),
    contributedNominalCents: toCents(contributedNominal),
    contributedTodayCents: toCents(contributedToday),
    earningsNominalCents: toCents(finalNominal.minus(contributedNominal)),
    earningsTodayCents: toCents(finalToday.minus(contributedToday)),
    points,
  };
}

/**
 * Aporte mensal (em reais de hoje) para chegar a `targetTodayCents` em `months` meses.
 * 0 se o valor inicial sozinho já chega; `null` se o prazo é zero e ele não chega.
 */
export function requiredMonthlyContribution(input: {
  targetTodayCents: DecimalInput;
  initialCents: number;
  months: number;
  rates: RealRate;
}): Decimal | null {
  const fromInitial = dec(input.initialCents).times(growth(input.rates.real, input.months));
  const gap = dec(input.targetTodayCents).minus(fromInitial);
  if (gap.lte(0)) return new Decimal(0);
  if (input.months === 0) return null;
  return gap.dividedBy(annuityFutureFactor(input.rates.real, input.months));
}

/**
 * Em quantos meses o patrimônio chega ao alvo (em valores de hoje). `null` se não chega em
 * `MAX_SIMULATION_MONTHS` (por exemplo, sem aporte e com rentabilidade real negativa).
 */
export function monthsToReach(input: {
  targetTodayCents: DecimalInput;
  initialCents: number;
  monthlyContributionCents: DecimalInput;
  rates: RealRate;
}): number | null {
  const target = dec(input.targetTodayCents);
  const contribution = dec(input.monthlyContributionCents);
  const factor = input.rates.real.plus(1);
  let balance = dec(input.initialCents);
  for (let month = 0; month <= MAX_SIMULATION_MONTHS; month += 1) {
    if (balance.gte(target)) return month;
    balance = balance.times(factor).plus(contribution);
  }
  return null;
}
