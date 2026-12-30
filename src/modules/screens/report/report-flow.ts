import {
  moneyValue,
  monthName,
  shortMonthName,
  wholeMoneyLabel,
  compactDayLabel,
} from "@/shared/format";
import type { ReportFlow, SpendingDailyResponse } from "@/shared/schemas";
import { type ReportPeriod, dayNumber, toRangeLabel } from "./report-period";
import { type ReportUnit, sumUnits } from "./report-units";

const DAYS_IN_WEEK = 7;

interface FlowGroup {
  label: string;
  shortLabel: string;
  isPartial: boolean;
  incomeCents: number;
  spentCents: number;
}

/** O nome de cada grupo de barras e o dele como o mais caro. */
const GROUP_WORDS = {
  day: { name: "dia", mostExpensive: "Dia mais caro", sentence: "O dia mais caro" },
  week: { name: "semana", mostExpensive: "Semana mais cara", sentence: "A semana mais cara" },
  month: { name: "mês", mostExpensive: "Mês mais caro", sentence: "O mês mais caro" },
} as const;

/** Entradas e saídas por dia (7 dias), semana (este mês) ou mês. */
export function toReportFlow(
  period: ReportPeriod,
  units: ReportUnit[],
  currentMonth: SpendingDailyResponse,
): ReportFlow {
  const groups = toGroups(period, units, currentMonth);
  const words = GROUP_WORDS[getGrouping(period)];
  const mostExpensive = groups.reduce<FlowGroup | null>(
    (top, group) => (group.spentCents > (top?.spentCents ?? 0) ? group : top),
    null,
  );
  const reference = toReference(period);
  return {
    title: `Entradas e saídas por ${words.name}`,
    subtitle: `Quanto entrou e saiu em cada ${words.name} ${reference}`,
    shortSubtitle: `Em R$ mil, por ${words.name} ${reference}`,
    mostExpensive: { label: words.mostExpensive, value: mostExpensive?.label ?? "—" },
    groups: groups.map(({ incomeCents, spentCents, ...group }) => ({
      ...group,
      income: moneyValue(incomeCents),
      spent: moneyValue(spentCents),
    })),
    description: `Entradas e saídas por ${words.name}: ${groups.map(describeGroup).join("; ")}.`,
    partialNote: groups.some(({ isPartial }) => isPartial) ? `${words.name} em andamento` : null,
    conclusion: mostExpensive
      ? [
          { text: `${words.sentence} foi `, isEmphasized: false },
          { text: mostExpensive.label, isEmphasized: true },
          {
            text: `, com ${wholeMoneyLabel(mostExpensive.spentCents)} de saídas.`,
            isEmphasized: false,
          },
        ]
      : [{ text: "Nenhuma saída no período.", isEmphasized: false }],
  };
}

function getGrouping({ id, unit }: ReportPeriod): keyof typeof GROUP_WORDS {
  if (id === "month") return "week";
  return unit;
}

function toGroups(
  period: ReportPeriod,
  units: ReportUnit[],
  currentMonth: SpendingDailyResponse,
): FlowGroup[] {
  switch (getGrouping(period)) {
    case "day":
      return units.map(({ key, incomeCents, spentCents }) => ({
        label: key === period.to ? "Hoje" : compactDayLabel(key),
        shortLabel: String(dayNumber(key)),
        isPartial: false,
        incomeCents,
        spentCents,
      }));
    case "week":
      return toWeeks(units, currentMonth);
    case "month":
      return units.map(({ key, incomeCents, spentCents }) => ({
        label: `${shortMonthName(key)} ${key.slice(2, 4)}`,
        shortLabel: shortMonthName(key),
        isPartial: key === period.to.slice(0, 7),
        incomeCents,
        spentCents,
      }));
  }
}

/** Semanas contadas do dia 1º (1 a 7, 8 a 14…); a última vai até hoje. */
function toWeeks(units: ReportUnit[], currentMonth: SpendingDailyResponse): FlowGroup[] {
  const { throughDay, daysInMonth, month } = currentMonth;
  const weeks: FlowGroup[] = [];
  for (let firstDay = 1; firstDay <= throughDay; firstDay += DAYS_IN_WEEK) {
    const fullWeekEnd = firstDay + DAYS_IN_WEEK - 1;
    const lastDay = Math.min(fullWeekEnd, throughDay);
    const days = units.slice(firstDay - 1, lastDay);
    const range = (separator: string) =>
      firstDay === lastDay ? String(firstDay) : `${firstDay}${separator}${lastDay}`;
    weeks.push({
      label: `${range(" a ")} ${shortMonthName(month)}`,
      shortLabel: range("–"),
      isPartial: lastDay < fullWeekEnd && lastDay < daysInMonth,
      incomeCents: sumUnits(days, "incomeCents"),
      spentCents: sumUnits(days, "spentCents"),
    });
  }
  return weeks;
}

function toReference(period: ReportPeriod): string {
  if (period.id === "month") return `de ${monthName(period.to)}`;
  if (period.id === "7d") return "dos últimos 7 dias";
  return `de ${toRangeLabel(period)}`;
}

function describeGroup({ label, incomeCents, spentCents }: FlowGroup): string {
  return `${label}, entrou ${wholeMoneyLabel(incomeCents)} e saiu ${wholeMoneyLabel(spentCents)}`;
}
