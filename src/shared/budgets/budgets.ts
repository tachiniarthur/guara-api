import { addDaysToDayKey, addMonthsToDayKey } from "../dates";
import { dec, toPercentString } from "../finance";

/**
 * Tetos de gasto (E08), TS puro. Faixas de aviso PROVISÓRIAS: 80% e 100% do teto, um aviso por
 * teto, faixa e mês.
 */
export const BUDGET_WARNING_BANDS = [80, 100] as const;
export type BudgetBand = (typeof BUDGET_WARNING_BANDS)[number];
export type BudgetStatus = "ok" | "attention" | "exceeded";

/** `ok` abaixo de 80%, `attention` de 80%, `exceeded` de 100%. */
export function budgetStatus(spentCents: number, limitCents: number): BudgetStatus {
  if (spentCents >= limitCents) return "exceeded";
  if (spentCents * 100 >= limitCents * 80) return "attention";
  return "ok";
}

/** Faixas já alcançadas pelo gasto (80 e/ou 100). */
export function bandsReached(spentCents: number, limitCents: number): BudgetBand[] {
  return BUDGET_WARNING_BANDS.filter((band) => spentCents * 100 >= limitCents * band);
}

/** Parte do teto usada ("86.40"). */
export function usedPct(spentCents: number, limitCents: number): string {
  return toPercentString(dec(spentCents).dividedBy(limitCents));
}

/** Último dia do mês `YYYY-MM`. */
export function lastDayOfMonth(month: string): string {
  return addDaysToDayKey(addMonthsToDayKey(`${month}-01`, 1), -1);
}

/**
 * Projeção linear até o fim do mês: o ritmo dos dias que já passaram vezes os dias do mês. Mês
 * que já acabou: o próprio gasto.
 */
export function projectedSpend(spentCents: number, month: string, today: string): number {
  const last = lastDayOfMonth(month);
  if (today >= last) return spentCents;
  const elapsed = Number(today.slice(8, 10));
  const days = Number(last.slice(8, 10));
  return Math.round((spentCents * days) / elapsed);
}
