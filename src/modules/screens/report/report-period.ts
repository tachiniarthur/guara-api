import { addDaysToDayKey, addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { monthName } from "@/shared/format";
import type { ReportPeriodId, ReportScreenResponse } from "@/shared/schemas";

/** Meses de cada período, com o atual. */
const MONTH_COUNT: Record<ReportPeriodId, number> = { "7d": 1, month: 1, "3m": 3, "12m": 12 };
const SCOPE_LABEL = "todos os bancos";

export interface ReportPeriod {
  id: ReportPeriodId;
  /** Dias de São Paulo, inclusive; o fim é sempre hoje. */
  from: string;
  to: string;
  /** Cada ponto dos gráficos: um dia ou um mês. */
  unit: "day" | "month";
  monthCount: number;
}

export function getReportPeriod(id: ReportPeriodId, now: Date): ReportPeriod {
  const today = dayKeyInSaoPaulo(now);
  const monthCount = MONTH_COUNT[id];
  const firstMonthDay = addMonthsToDayKey(`${today.slice(0, 7)}-01`, 1 - monthCount);
  return {
    id,
    from: id === "7d" ? addDaysToDayKey(today, -6) : firstMonthDay,
    to: today,
    unit: monthCount > 1 ? "month" : "day",
    monthCount,
  };
}

/** Os meses (`YYYY-MM`) que o período toca, do mais antigo ao atual. */
export function monthsOf({ from, to }: ReportPeriod): string[] {
  const months: string[] = [];
  for (let day = `${from.slice(0, 7)}-01`; day <= to; day = addMonthsToDayKey(day, 1)) {
    months.push(day.slice(0, 7));
  }
  return months;
}

/** O período com os textos do cabeçalho. */
export function toPeriodHeader(period: ReportPeriod): ReportScreenResponse["period"] {
  const { id, from, to } = period;
  return { id, from, to, rangeLabel: toRangeLabel(period), scopeLabel: SCOPE_LABEL };
}

/** "1 a 23 de novembro", "28 de outubro a 3 de novembro", "dezembro de 2025 a novembro de 2026". */
export function toRangeLabel({ from, to, unit }: ReportPeriod): string {
  if (unit === "month") {
    const startYear = isSamePart(from, to, 4) ? "" : ` de ${from.slice(0, 4)}`;
    return `${monthName(from)}${startYear} a ${monthName(to)} de ${to.slice(0, 4)}`;
  }
  const startMonth = isSamePart(from, to, 7) ? "" : ` de ${monthName(from)}`;
  return `${dayNumber(from)}${startMonth} a ${dayNumber(to)} de ${monthName(to)}`;
}

/** O dia do mês de uma chave "YYYY-MM-DD". */
export function dayNumber(day: string): number {
  return Number(day.slice(8, 10));
}

function isSamePart(a: string, b: string, length: number): boolean {
  return a.slice(0, length) === b.slice(0, length);
}
