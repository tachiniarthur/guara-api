import { compactDayLabel, dayLabel, shortMonthName } from "@/shared/format";
import type { SpendingDailyResponse, SpendingMonthlyResponse } from "@/shared/schemas";
import type { ReportPeriod } from "./report-period";

/** Um ponto dos gráficos: um dia (`YYYY-MM-DD`) ou um mês (`YYYY-MM`). */
export interface ReportUnit {
  key: string;
  incomeCents: number;
  spentCents: number;
  /** Quanto o saldo das contas mudou. Compra no cartão não muda; pagar a fatura muda. */
  balanceChangeCents: number;
}

export interface ReportUnitSources {
  daily: SpendingDailyResponse[];
  monthly: SpendingMonthlyResponse | null;
  /** Entradas menos saídas das contas em cada dia; `null` quando o saldo não é conhecido. */
  accountsNetByDay: ReadonlyMap<string, number> | null;
}

/** Os dias ou meses do período, do mais antigo ao atual. */
export function toReportUnits(period: ReportPeriod, sources: ReportUnitSources): ReportUnit[] {
  const netByUnit = groupNet(sources.accountsNetByDay, period.unit);
  return toFlows(period, sources).map((flow) => ({
    ...flow,
    // Sem o saldo das contas, a linha é a sobra acumulada.
    balanceChangeCents: netByUnit
      ? (netByUnit.get(flow.key) ?? 0)
      : flow.incomeCents - flow.spentCents,
  }));
}

function groupNet(
  netByDay: ReadonlyMap<string, number> | null,
  unit: ReportPeriod["unit"],
): ReadonlyMap<string, number> | null {
  if (netByDay === null || unit === "day") return netByDay;
  const netByMonth = new Map<string, number>();
  for (const [day, netCents] of netByDay) {
    const month = day.slice(0, 7);
    netByMonth.set(month, (netByMonth.get(month) ?? 0) + netCents);
  }
  return netByMonth;
}

function toFlows(
  period: ReportPeriod,
  { daily, monthly }: ReportUnitSources,
): Array<Omit<ReportUnit, "balanceChangeCents">> {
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

export function sumUnits(
  units: ReportUnit[],
  field: "incomeCents" | "spentCents" | "balanceChangeCents",
): number {
  return units.reduce((sum, unit) => sum + unit[field], 0);
}

/**
 * O saldo no fim de cada ponto: o de hoje, voltando pelo que mudou depois. É uma
 * estimativa, porque a API ainda não guarda o saldo dos dias passados.
 */
export function toClosingBalances(units: ReportUnit[], balanceTodayCents: number): number[] {
  const closing: number[] = [];
  let laterCents = 0;
  for (const unit of units.toReversed()) {
    closing.push(balanceTodayCents - laterCents);
    laterCents += unit.balanceChangeCents;
  }
  return closing.reverse();
}

/** O saldo nas pontas do período. Sem o das contas, ele começa em zero e vira a sobra. */
export function toBalanceEdges(
  units: ReportUnit[],
  accountsTotalCents: number | null,
): { startCents: number; todayCents: number; leftoverCents: number } {
  const leftoverCents = sumUnits(units, "incomeCents") - sumUnits(units, "spentCents");
  const todayCents = accountsTotalCents ?? leftoverCents;
  return {
    leftoverCents,
    todayCents,
    startCents: todayCents - sumUnits(units, "balanceChangeCents"),
  };
}

/** "5 nov" nos dias, "nov" nos meses. */
export function shortUnitLabel({ key }: ReportUnit): string {
  return key.length > 7 ? compactDayLabel(key) : shortMonthName(key);
}

/** "23 nov · seg". */
export function timelineDayLabel(day: string): string {
  return `${compactDayLabel(day)} · ${dayLabel(day, "EEEE").slice(0, 3)}`;
}
