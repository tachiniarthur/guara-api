import { dayLabel, shortMonthName } from "@/shared/format";
import type { SpendingDailyResponse, SpendingMonthlyResponse } from "@/shared/schemas";
import { type ReportPeriod, dayNumber } from "./report-period";

/** Um ponto dos gráficos: um dia (`YYYY-MM-DD`) ou um mês (`YYYY-MM`). */
export interface ReportUnit {
  key: string;
  incomeCents: number;
  spentCents: number;
}

/** Os dias ou meses do período, do mais antigo ao atual. */
export function toReportUnits(
  period: ReportPeriod,
  { daily, monthly }: { daily: SpendingDailyResponse[]; monthly: SpendingMonthlyResponse | null },
): ReportUnit[] {
  if (period.unit === "month") {
    return (monthly?.months ?? []).map(({ month, incomeCents, spentCents }) => ({
      key: month,
      incomeCents: incomeCents ?? 0,
      spentCents: spentCents ?? 0,
    }));
  }
  return daily
    .flatMap(({ month, days }) =>
      days.map(({ day, incomeCents, spentCents }) => ({
        key: `${month}-${String(day).padStart(2, "0")}`,
        incomeCents,
        spentCents,
      })),
    )
    .filter(({ key }) => key >= period.from && key <= period.to)
    .sort((a, b) => a.key.localeCompare(b.key));
}

export function sumUnits(units: ReportUnit[], field: "incomeCents" | "spentCents"): number {
  return units.reduce((sum, unit) => sum + unit[field], 0);
}

/**
 * O saldo no fim de cada ponto: o de hoje, voltando pelo que entrou e saiu depois. É uma
 * estimativa, porque a API ainda não guarda o saldo dos dias passados.
 */
export function toClosingBalances(units: ReportUnit[], balanceTodayCents: number): number[] {
  const closing: number[] = [];
  let laterCents = 0;
  for (const unit of units.toReversed()) {
    closing.push(balanceTodayCents - laterCents);
    laterCents += unit.incomeCents - unit.spentCents;
  }
  return closing.reverse();
}

/** "5 nov" nos dias, "nov" nos meses. */
export function shortUnitLabel({ key }: ReportUnit): string {
  return key.length > 7 ? shortDayLabel(key) : shortMonthName(key);
}

/** "5 nov". */
export function shortDayLabel(day: string): string {
  return `${dayNumber(day)} ${shortMonthName(day)}`;
}

/** "23 nov · seg". */
export function timelineDayLabel(day: string): string {
  return `${shortDayLabel(day)} · ${dayLabel(day, "EEEE").slice(0, 3)}`;
}
