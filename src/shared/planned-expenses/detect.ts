import { addMonthsToMonthKey, monthOfDay } from "./months";

/**
 * Gasto recorrente nos lançamentos (sugestão de gasto futuro), TS puro. Regras PROVISÓRIAS:
 *
 * - Mesmo estabelecimento (`merchant_key`), o que soma no gasto (débito de compra, tarifa e
 *   outro), fora das categorias que não são gasto fixo (`NOT_RECURRING_CATEGORIES`).
 * - Soma por mês. Recorrente = pelo menos 3 meses seguidos com gasto, terminando no mês atual ou
 *   no anterior (a cobrança deste mês pode ainda não ter caído).
 * - Valor parecido: nos 3 meses mais recentes da sequência, cada um até 10% da média deles.
 * - Valor sugerido: o do mês mais recente da sequência.
 */

/** Diferença aceita entre os meses da sequência. */
export const RECURRING_SIMILAR_AMOUNT = 0.1;
/** Meses seguidos que fazem um gasto recorrente. */
export const RECURRING_MIN_MONTHS = 3;
/** Histórico olhado na detecção. */
export const RECURRING_LOOKBACK_MONTHS = 12;
/** Categorias que nunca viram gasto fixo sugerido (movimentações e receitas). */
export const NOT_RECURRING_CATEGORIES: ReadonlySet<string> = new Set([
  "transfers",
  "investments",
  "salary",
  "other_income",
]);

export interface ChargeForRecurring {
  /** Dia em São Paulo, "YYYY-MM-DD". */
  occurredOn: string;
  amountCents: number;
}

export interface RecurringExpense {
  /** Meses da sequência, do mais antigo ao mais novo ("YYYY-MM"). */
  months: string[];
  /** Total do mês mais recente da sequência. */
  amountCents: number;
  /** Último dia com cobrança. */
  lastChargeOn: string;
}

/** Sequência de meses com gasto parecido do estabelecimento, ou `null`. */
export function detectRecurringExpense(
  charges: readonly ChargeForRecurring[],
  currentMonth: string,
): RecurringExpense | null {
  const byMonth = new Map<string, number>();
  let lastChargeOn: string | null = null;
  for (const charge of charges) {
    if (charge.amountCents <= 0) continue;
    const month = monthOfDay(charge.occurredOn);
    byMonth.set(month, (byMonth.get(month) ?? 0) + charge.amountCents);
    if (!lastChargeOn || charge.occurredOn > lastChargeOn) lastChargeOn = charge.occurredOn;
  }
  if (!lastChargeOn) return null;

  const previous = addMonthsToMonthKey(currentMonth, -1);
  const end = byMonth.has(currentMonth) ? currentMonth : byMonth.has(previous) ? previous : null;
  if (!end) return null;

  const months = [end];
  for (let month = addMonthsToMonthKey(end, -1); byMonth.has(month);) {
    months.unshift(month);
    month = addMonthsToMonthKey(month, -1);
  }
  if (months.length < RECURRING_MIN_MONTHS) return null;

  const recent = months.slice(-RECURRING_MIN_MONTHS).map((month) => byMonth.get(month)!);
  const average = recent.reduce((total, value) => total + value, 0) / recent.length;
  if (recent.some((value) => Math.abs(value - average) > average * RECURRING_SIMILAR_AMOUNT)) {
    return null;
  }
  return { months, amountCents: byMonth.get(end)!, lastChargeOn };
}
