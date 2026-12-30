import type { SpendingSummaryResponse } from "@/shared/schemas";
import { sinceFirstMovement } from "@/shared/spending";
import { spentIn } from "./budgets-screen.mapper";

/** Meses fechados que entram na média. */
const AVERAGE_MONTHS = 3;

/**
 * Média da categoria nos últimos meses fechados (o último da lista é o atual, que fica de fora);
 * `null` sem nenhum mês fechado com movimento.
 */
export function closedMonthsAverage(
  months: readonly SpendingSummaryResponse[],
  categoryId: string,
): { cents: number; monthCount: number } | null {
  const closed = sinceFirstMovement(months.slice(0, -1)).slice(-AVERAGE_MONTHS);
  if (closed.length === 0) return null;
  const total = closed.reduce((sum, month) => sum + spentIn(month, categoryId), 0);
  return { cents: Math.round(total / closed.length), monthCount: closed.length };
}
