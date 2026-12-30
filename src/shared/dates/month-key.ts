/**
 * Aritmética de mês civil sobre "YYYY-MM" (já em São Paulo), sem fuso. TS puro.
 */
const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

function parse(month: string): [number, number] {
  const match = MONTH_KEY.exec(month);
  if (!match) throw new RangeError(`mês inválido: ${month}`);
  return [Number(match[1]), Number(match[2])];
}

/** Soma meses a "YYYY-MM" (negativo volta). */
export function addMonthsToMonthKey(month: string, months: number): string {
  const [year, value] = parse(month);
  const index = year * 12 + (value - 1) + months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Meses de `from` até `to` (positivo quando `to` vem depois). */
export function monthsBetween(from: string, to: string): number {
  const [fromYear, fromMonth] = parse(from);
  const [toYear, toMonth] = parse(to);
  return (toYear - fromYear) * 12 + (toMonth - fromMonth);
}

/** "YYYY-MM" de um dia "YYYY-MM-DD". */
export const monthOfDay = (day: string): string => day.slice(0, 7);

/** Primeiro dia do mês, como o banco guarda ("YYYY-MM-01"). */
export const firstDayOf = (month: string): string => `${month}-01`;
