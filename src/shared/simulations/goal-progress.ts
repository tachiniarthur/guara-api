/**
 * Metas: a conversão do alvo de uma simulação (em reais de hoje) para o valor nominal na data, e
 * o progresso (quanto do alvo nominal já existe e, pelas premissas, quanto ele vale hoje e
 * quanto falta aportar por mês até a data). TS puro, sem Nest.
 */
import { addMonthsToDayKey } from "../dates";
import { Decimal, dec, toPercentString } from "../finance";
import { type RequiredContribution, requiredContribution } from "./modes";
import {
  type MonthlyRates,
  growth,
  monthlyRate,
  requiredMonthlyContribution,
  toCents,
} from "./projection";

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDay(day: string): [number, number, number] {
  const match = DAY_KEY.exec(day);
  if (!match) throw new RangeError(`dia inválido: ${day}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Meses inteiros de `from` até `to` (dias "YYYY-MM-DD"); 0 se `to` já passou. É o inverso de
 * `addMonthsToDayKey`: de 31/01 a 28/02 é um mês, porque fevereiro não tem dia 31.
 */
export function wholeMonthsBetween(from: string, to: string): number {
  const [fromYear, fromMonth] = parseDay(from);
  const [toYear, toMonth] = parseDay(to);
  const months = (toYear - fromYear) * 12 + (toMonth - fromMonth);
  const isLastMonthComplete = addMonthsToDayKey(from, months) <= to;
  return Math.max(0, isLastMonthComplete ? months : months - 1);
}

export interface GoalTargetConversion {
  /** O alvo da simulação, em reais de hoje. */
  targetTodayCents: number;
  /** Inflação das premissas salvas na simulação, % ao ano. */
  annualInflationPct: string;
  /** Meses de hoje até a data da meta. */
  months: number;
  /** O que a meta guarda: o alvo de hoje × (1 + inflação ao mês)^meses. */
  targetNominalCents: number;
}

/**
 * Alvo de simulação (reais de hoje) → valor nominal na data da meta, pela inflação das premissas
 * da simulação, capitalizada ao mês como no simulador.
 */
export function goalTargetFromSimulation(input: {
  targetTodayCents: number;
  annualInflationPct: string;
  months: number;
}): GoalTargetConversion {
  const nominal = dec(input.targetTodayCents).times(
    growth(monthlyRate(input.annualInflationPct), input.months),
  );
  return { ...input, targetNominalCents: toCents(nominal) };
}

export interface SimpleGoalPace {
  remainingCents: number;
  /** Meses do calendário até a data; no mínimo 1. */
  months: number;
  monthlyCents: number;
}

/** A conta simples de uma meta, sem rendimento nem inflação: o que falta dividido pelos meses. */
export function simpleGoalPace(input: {
  targetCents: number;
  currentCents: number;
  targetDate: string;
  today: string;
}): SimpleGoalPace {
  const [todayYear, todayMonth] = parseDay(input.today);
  const [targetYear, targetMonth] = parseDay(input.targetDate);
  const months = Math.max(1, (targetYear - todayYear) * 12 + (targetMonth - todayMonth));
  const remainingCents = Math.max(0, input.targetCents - input.currentCents);
  return { remainingCents, months, monthlyCents: Math.ceil(remainingCents / months) };
}

export interface GoalProgressInput {
  /** Alvo nominal na data. */
  targetCents: number;
  targetDate: string;
  /** Hoje, dia de São Paulo. */
  today: string;
  /** Valor atual; `null` quando não há valor informado ou nenhuma posição tem valor. */
  currentCents: number | null;
  /** Premissas padrão; `null` quando falta alguma taxa. */
  rates: MonthlyRates | null;
}

export interface GoalProgress {
  currentCents: number | null;
  pct: string | null;
  remainingCents: number | null;
  achieved: boolean | null;
  monthsLeft: number;
  targetTodayCents: number | null;
  requiredContribution: RequiredContribution | null;
}

export function goalProgress(input: GoalProgressInput): GoalProgress {
  const monthsLeft = wholeMonthsBetween(input.today, input.targetDate);
  const { currentCents, rates } = input;
  const targetToday = rates
    ? dec(input.targetCents).dividedBy(growth(rates.inflation, monthsLeft))
    : null;
  const achieved = currentCents === null ? null : currentCents >= input.targetCents;

  let required: RequiredContribution | null = null;
  if (rates && targetToday && currentCents !== null) {
    const monthly = requiredMonthlyContribution({
      targetTodayCents: targetToday,
      initialCents: currentCents,
      months: monthsLeft,
      rates,
    });
    if (monthly) required = requiredContribution(monthly, rates, monthsLeft);
  }

  return {
    currentCents,
    pct:
      currentCents === null
        ? null
        : toPercentString(new Decimal(currentCents).dividedBy(input.targetCents)),
    remainingCents: currentCents === null ? null : Math.max(0, input.targetCents - currentCents),
    achieved,
    monthsLeft,
    targetTodayCents: targetToday && toCents(targetToday),
    requiredContribution: required,
  };
}
