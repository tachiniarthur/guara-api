/**
 * Calendário do pregão regular das bolsas dos EUA (NYSE e Nasdaq seguem a mesma grade), no fuso
 * de Nova York: das 9h30 às 16h, de segunda a sexta, fora dos feriados da NYSE.
 *
 * Feriados por regra (conferidos com a página de feriados da NYSE, 2026-11): Ano-Novo, Martin
 * Luther King Jr. (3ª segunda de janeiro), Presidents' Day (3ª segunda de fevereiro), Sexta-feira
 * Santa, Memorial Day (última segunda de maio), Juneteenth (19/06, desde 2022), Independência
 * (04/07), Labor Day (1ª segunda de setembro), Ação de Graças (4ª quinta de novembro) e Natal.
 * Feriado no sábado passa para a sexta e no domingo, para a segunda; a exceção é o Ano-Novo no
 * sábado, que a NYSE não compensa (a sexta 31/12 tem pregão).
 *
 * Como o calendário da B3, é aproximação para agenda de jobs e validade de cache: os pregões
 * mais curtos (13h na véspera de Natal e no dia seguinte à Ação de Graças) e os fechamentos
 * extraordinários não estão modelados.
 *
 * TS puro, sem Nest.
 */
import { TZDate } from "@date-fns/tz";
import { easterSunday } from "./b3-calendar";

export const NEW_YORK_TIME_ZONE = "America/New_York";

type DateInput = Date | number | string;

const pad = (value: number) => String(value).padStart(2, "0");
const key = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

/** Dia da semana (0 = domingo) de uma data civil. */
const weekdayOf = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day)).getUTCDay();

/** Data civil deslocada em dias. */
function shiftCivil(year: number, month: number, day: number, days: number): string {
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return key(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** n-ésima ocorrência (1 = primeira) do dia da semana no mês. */
function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  const first = weekdayOf(year, month, 1);
  const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
  return key(year, month, day);
}

/** Última ocorrência do dia da semana no mês. */
function lastWeekday(year: number, month: number, weekday: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = weekdayOf(year, month, lastDay);
  return key(year, month, lastDay - ((last - weekday + 7) % 7));
}

/** Feriado de data fixa com a compensação da NYSE (sábado → sexta, domingo → segunda). */
function observed(year: number, month: number, day: number): string | null {
  const weekday = weekdayOf(year, month, day);
  if (weekday === 6) return shiftCivil(year, month, day, -1);
  if (weekday === 0) return shiftCivil(year, month, day, 1);
  return key(year, month, day);
}

const holidayCache = new Map<number, Set<string>>();

/** Dias sem pregão nos EUA no ano, como "YYYY-MM-DD". */
export function usMarketHolidays(year: number): Set<string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const easter = easterSunday(year);
  const holidays = new Set<string>([
    nthWeekday(year, 1, 1, 3), // Martin Luther King Jr. Day
    nthWeekday(year, 2, 1, 3), // Presidents' Day
    shiftCivil(year, easter.month, easter.day, -2), // Sexta-feira Santa
    lastWeekday(year, 5, 1), // Memorial Day
    nthWeekday(year, 9, 1, 1), // Labor Day
    nthWeekday(year, 11, 4, 4), // Ação de Graças
  ]);
  // Ano-Novo: no sábado, a NYSE não fecha a sexta anterior (que é do ano anterior).
  if (weekdayOf(year, 1, 1) !== 6) holidays.add(observed(year, 1, 1)!);
  if (year >= 2022) holidays.add(observed(year, 6, 19)!); // Juneteenth
  holidays.add(observed(year, 7, 4)!); // Independência
  holidays.add(observed(year, 12, 25)!); // Natal
  holidayCache.set(year, holidays);
  return holidays;
}

function inNewYork(date: DateInput): TZDate {
  const time = typeof date === "number" ? date : new Date(date).getTime();
  const value = new TZDate(time, NEW_YORK_TIME_ZONE);
  if (Number.isNaN(value.getTime())) throw new RangeError(`data inválida: ${String(date)}`);
  return value;
}

/** "YYYY-MM-DD" do dia em Nova York. */
export function dayKeyInNewYork(date: DateInput): string {
  const value = inNewYork(date);
  return key(value.getFullYear(), value.getMonth() + 1, value.getDate());
}

/** Dia com pregão nos EUA (segunda a sexta, fora dos feriados), no dia de NY do instante. */
export function isUsTradingDay(date: DateInput): boolean {
  const value = inNewYork(date);
  const weekday = value.getDay();
  if (weekday === 0 || weekday === 6) return false;
  return !usMarketHolidays(value.getFullYear()).has(dayKeyInNewYork(value));
}

/** Abertura (9h30) e fechamento (16h) no dia de NY do instante, mesmo que não haja pregão. */
export function usSessionWindow(date: DateInput): { opensAt: Date; closesAt: Date } {
  const day = inNewYork(date);
  const at = (hour: number, minute: number) =>
    new Date(
      new TZDate(
        day.getFullYear(),
        day.getMonth(),
        day.getDate(),
        hour,
        minute,
        NEW_YORK_TIME_ZONE,
      ).getTime(),
    );
  return { opensAt: at(9, 30), closesAt: at(16, 0) };
}

/** O pregão dos EUA está aberto neste instante? */
export function isUsSessionOpen(date: DateInput): boolean {
  if (!isUsTradingDay(date)) return false;
  const now = new Date(date).getTime();
  const { opensAt, closesAt } = usSessionWindow(date);
  return now >= opensAt.getTime() && now < closesAt.getTime();
}

/** Dia de NY a `offset` dias do instante, ao meio-dia (longe das trocas de horário). */
function noonInNewYork(date: DateInput, offset: number): TZDate {
  const day = inNewYork(date);
  return new TZDate(
    day.getFullYear(),
    day.getMonth(),
    day.getDate() + offset,
    12,
    NEW_YORK_TIME_ZONE,
  );
}

/** Próxima abertura depois do instante (o próprio dia, se ainda não abriu). */
export function nextUsSessionOpen(date: DateInput): Date {
  const start = new Date(date).getTime();
  for (let offset = 0; offset < 15; offset += 1) {
    const candidate = noonInNewYork(start, offset);
    if (!isUsTradingDay(candidate)) continue;
    const { opensAt } = usSessionWindow(candidate);
    if (opensAt.getTime() > start) return opensAt;
  }
  throw new RangeError("nenhum pregão nos EUA nos próximos 15 dias");
}

/** Último fechamento até o instante (o do próprio dia, se já fechou). */
export function lastUsSessionClose(date: DateInput): Date {
  const start = new Date(date).getTime();
  for (let offset = 0; offset > -15; offset -= 1) {
    const candidate = noonInNewYork(start, offset);
    if (!isUsTradingDay(candidate)) continue;
    const { closesAt } = usSessionWindow(candidate);
    if (closesAt.getTime() <= start) return closesAt;
  }
  throw new RangeError("nenhum pregão nos EUA nos últimos 15 dias");
}
