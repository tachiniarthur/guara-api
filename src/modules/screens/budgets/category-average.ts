/** Meses fechados que entram na média. */
const AVERAGE_MONTHS = 3;

/** Média dos últimos meses fechados (o último da lista é o atual, que fica de fora). */
export function closedMonthsAverage(
  monthlySpentCents: readonly number[],
): { cents: number; monthCount: number } | null {
  const closed = monthlySpentCents.slice(0, -1).slice(-AVERAGE_MONTHS);
  if (closed.length === 0) return null;
  const total = closed.reduce((sum, cents) => sum + cents, 0);
  return { cents: Math.round(total / closed.length), monthCount: closed.length };
}
