/**
 * Calendário do pregão da B3 (mercado à vista de ações), no fuso de São Paulo.
 *
 * Grade conferida em 2026-10 (Ofício Circular 005/2026-PRE e notas da B3): negociação das 10h
 * às 17h enquanto vigora o horário de verão dos EUA, e das 10h às 18h no resto do ano (a B3
 * acompanha a mudança na segunda-feira seguinte à troca de horário em Nova York). Feriados: os
 * nacionais, Carnaval, Sexta-feira Santa, Corpus Christi, 24 e 31 de dezembro.
 *
 * É uma aproximação para agenda de jobs e TTL de cache, não a fonte da verdade do pregão:
 * pregões especiais (ex.: Quarta-feira de Cinzas, que abre à tarde) não estão modelados.
 *
 * TS puro, sem Nest.
 */
import { TZDate } from "@date-fns/tz";
import { APP_TIME_ZONE } from "./dates";

const NEW_YORK = "America/New_York";
const OPEN_HOUR = 10;

type DateInput = Date | number | string;

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

const pad = (value: number) => String(value).padStart(2, "0");
const key = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

/** Soma dias a uma data civil (sem fuso: só calendário). */
function shiftCivil(year: number, month: number, day: number, days: number): string {
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return key(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

const holidayCache = new Map<number, Set<string>>();

/** Dias sem pregão no ano, como "YYYY-MM-DD". */
export function b3Holidays(year: number): Set<string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const easter = easterSunday(year);
  const fixed = [
    [1, 1], // Confraternização Universal
    [4, 21], // Tiradentes
    [5, 1], // Dia do Trabalho
    [9, 7], // Independência
    [10, 12], // Nossa Senhora Aparecida
    [11, 2], // Finados
    [11, 15], // Proclamação da República
    [11, 20], // Dia Nacional de Zumbi e da Consciência Negra
    [12, 24], // véspera de Natal: sem pregão
    [12, 25], // Natal
    [12, 31], // último dia do ano: sem pregão
  ] as const;
  const holidays = new Set<string>(fixed.map(([month, day]) => key(year, month, day)));
  holidays.add(shiftCivil(year, easter.month, easter.day, -48)); // segunda de Carnaval
  holidays.add(shiftCivil(year, easter.month, easter.day, -47)); // terça de Carnaval
  holidays.add(shiftCivil(year, easter.month, easter.day, -2)); // Sexta-feira Santa
  holidays.add(shiftCivil(year, easter.month, easter.day, 60)); // Corpus Christi
  holidayCache.set(year, holidays);
  return holidays;
}

function inSaoPaulo(date: DateInput): TZDate {
  const time = typeof date === "number" ? date : new Date(date).getTime();
  const value = new TZDate(time, APP_TIME_ZONE);
  if (Number.isNaN(value.getTime())) throw new RangeError(`data inválida: ${String(date)}`);
  return value;
}

/** "YYYY-MM-DD" do dia em São Paulo. */
export function dayKeyInSaoPaulo(date: DateInput): string {
  const value = inSaoPaulo(date);
  return key(value.getFullYear(), value.getMonth() + 1, value.getDate());
}

/** Dia útil de pregão (segunda a sexta, fora dos feriados), no dia de SP do instante. */
export function isB3TradingDay(date: DateInput): boolean {
  const value = inSaoPaulo(date);
  const weekday = value.getDay();
  if (weekday === 0 || weekday === 6) return false;
  return !b3Holidays(value.getFullYear()).has(dayKeyInSaoPaulo(value));
}

/** O horário de verão dos EUA está valendo no instante? (offset de NY menor que em janeiro). */
export function isUsDaylightSavingTime(date: DateInput): boolean {
  const time = new Date(date).getTime();
  const year = new TZDate(time, NEW_YORK).getFullYear();
  const winterOffset = new TZDate(year, 0, 1, NEW_YORK).getTimezoneOffset();
  return new TZDate(time, NEW_YORK).getTimezoneOffset() < winterOffset;
}

/** Abertura e fechamento do pregão no dia de SP do instante (mesmo que não haja pregão). */
export function b3SessionWindow(date: DateInput): { opensAt: Date; closesAt: Date } {
  const day = inSaoPaulo(date);
  const noon = new TZDate(day.getFullYear(), day.getMonth(), day.getDate(), 12, APP_TIME_ZONE);
  const closeHour = isUsDaylightSavingTime(noon) ? 17 : 18;
  const at = (hour: number) =>
    new Date(
      new TZDate(day.getFullYear(), day.getMonth(), day.getDate(), hour, APP_TIME_ZONE).getTime(),
    );
  return { opensAt: at(OPEN_HOUR), closesAt: at(closeHour) };
}

/** O pregão está aberto neste instante? */
export function isB3SessionOpen(date: DateInput): boolean {
  if (!isB3TradingDay(date)) return false;
  const now = new Date(date).getTime();
  const { opensAt, closesAt } = b3SessionWindow(date);
  return now >= opensAt.getTime() && now < closesAt.getTime();
}

/** Próxima abertura do pregão depois do instante (o próprio dia, se ainda não abriu). */
export function nextB3SessionOpen(date: DateInput): Date {
  const start = new Date(date).getTime();
  const day = inSaoPaulo(start);
  for (let offset = 0; offset < 15; offset += 1) {
    const candidate = new TZDate(
      day.getFullYear(),
      day.getMonth(),
      day.getDate() + offset,
      12,
      APP_TIME_ZONE,
    );
    if (!isB3TradingDay(candidate)) continue;
    const { opensAt } = b3SessionWindow(candidate);
    if (opensAt.getTime() > start) return opensAt;
  }
  throw new RangeError("nenhum pregão nos próximos 15 dias");
}
