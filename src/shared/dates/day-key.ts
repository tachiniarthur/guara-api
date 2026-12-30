/**
 * Aritmética de dia civil sobre "YYYY-MM-DD", sem fuso: serve para janelas de pregão e séries
 * diárias, que já chegam como dia de São Paulo.
 *
 * TS puro, sem Nest.
 */
const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parse(day: string): [number, number, number] {
  const match = DAY_KEY.exec(day);
  if (!match) throw new RangeError(`dia inválido: ${day}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

const format = (date: Date) => date.toISOString().slice(0, 10);

/** "YYYY-MM-DD" de ano, mês (1 a 12) e dia; dia fora do mês anda para o vizinho. */
export function dayKeyOf(year: number, month: number, day: number): string {
  return format(new Date(Date.UTC(year, month - 1, day)));
}

export function addDaysToDayKey(day: string, days: number): string {
  const [year, month, date] = parse(day);
  return format(new Date(Date.UTC(year, month - 1, date + days)));
}

/** Soma meses; se o dia não existe no mês de destino, usa o último (31/03 − 1 mês = 28/02). */
export function addMonthsToDayKey(day: string, months: number): string {
  const [year, month, date] = parse(day);
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return format(new Date(Date.UTC(year, month - 1 + months, Math.min(date, lastDay))));
}

/** Último dia do mês `YYYY-MM`. */
export function lastDayOfMonth(month: string): string {
  return addDaysToDayKey(addMonthsToDayKey(`${month}-01`, 1), -1);
}

/** Do primeiro ao último dia do mês `YYYY-MM`, sem passar de hoje. */
export function monthDaysUntil(month: string, today: string): { from: string; to: string } {
  const last = lastDayOfMonth(month);
  return { from: `${month}-01`, to: last < today ? last : today };
}
