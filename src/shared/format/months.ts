import { capitalize } from "./text";

const MONTH_NAMES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/** Nome do mês de uma chave "YYYY-MM" ou "YYYY-MM-DD" ("novembro"). */
export function monthName(key: string): string {
  const name = MONTH_NAMES[Number(key.slice(5, 7)) - 1];
  if (!name) throw new RangeError(`mês inválido: ${key}`);
  return name;
}

/** As três primeiras letras do mês ("nov"). */
export function shortMonthName(key: string): string {
  return monthName(key).slice(0, 3);
}

/** "nov/2026". */
export function monthYearLabel(key: string): string {
  return `${shortMonthName(key)}/${key.slice(0, 4)}`;
}

/** O mês nos três tamanhos que as telas usam: "novembro", "Nov 2026" e "Novembro 2026". */
export function monthLabels(key: string): { name: string; short: string; long: string } {
  const year = key.slice(0, 4);
  return {
    name: monthName(key),
    short: `${capitalize(shortMonthName(key))} ${year}`,
    long: `${capitalize(monthName(key))} ${year}`,
  };
}
