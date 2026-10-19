/**
 * Datas são guardadas em UTC (timestamptz). "Dia" e "mês" do usuário são sempre calculados no
 * fuso de São Paulo e devolvidos como instantes UTC (`Date`).
 *
 * TS puro, sem dependência do Nest, para virar `packages/utils` no futuro.
 */
import { TZDate } from "@date-fns/tz";
import { endOfDay, endOfMonth, startOfDay, startOfMonth } from "date-fns";

export const APP_TIME_ZONE = "America/Sao_Paulo";

type DateInput = Date | number | string;

function inZone(date: DateInput): TZDate {
  const time = typeof date === "number" ? date : new Date(date).getTime();
  const value = new TZDate(time, APP_TIME_ZONE);
  if (Number.isNaN(value.getTime())) {
    throw new RangeError(`data inválida: ${String(date)}`);
  }
  return value;
}

const toUtc = (date: TZDate): Date => new Date(date.getTime());

/** 00:00:00.000 do dia em SP. */
export function startOfDayInSaoPaulo(date: DateInput): Date {
  return toUtc(startOfDay(inZone(date)));
}

/** 23:59:59.999 do dia em SP. */
export function endOfDayInSaoPaulo(date: DateInput): Date {
  return toUtc(endOfDay(inZone(date)));
}

/** 00:00:00.000 do dia 1 do mês em SP. */
export function startOfMonthInSaoPaulo(date: DateInput): Date {
  return toUtc(startOfMonth(inZone(date)));
}

/** 23:59:59.999 do último dia do mês em SP. */
export function endOfMonthInSaoPaulo(date: DateInput): Date {
  return toUtc(endOfMonth(inZone(date)));
}

/**
 * Intervalo semiaberto [start, end) do mês em SP. Prefira este em consultas SQL
 * (`>= start and < end`), que não depende de milissegundos.
 */
export function monthRangeInSaoPaulo(date: DateInput): { start: Date; end: Date } {
  const start = startOfMonthInSaoPaulo(date);
  const end = new Date(endOfMonthInSaoPaulo(date).getTime() + 1);
  return { start, end };
}

/** Chave "YYYY-MM" do mês em SP. */
export function monthKeyInSaoPaulo(date: DateInput): string {
  const value = inZone(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}`;
}
