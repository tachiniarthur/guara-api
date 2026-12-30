import { EMPTY_LABEL, roundToWholeUnits, wholeMoneyLabel, wholeMoneyValue } from "@/shared/format";
import type { MonthForecast, MonthlyTotals, SpendingPace } from "@/shared/schemas";
import { accumulatedAt } from "./spending-charts";

interface ForecastSources {
  pace: SpendingPace;
  monthly: MonthlyTotals;
  daysInMonth: number;
  isClosed: boolean;
  previousMonthLabel: string;
}

/** Para onde o mês caminha (ou como fechou), contra a média e o mês anterior. */
export function toMonthForecast(sources: ForecastSources): MonthForecast {
  const { pace, monthly, daysInMonth, isClosed } = sources;
  const day = pace.throughDay;
  const spentCents = accumulatedAt(pace.current.accumulatedCents, day);
  const projectedCents = monthly.projected?.cents ?? null;
  const headlineCents = isClosed ? spentCents : projectedCents;
  const elapsedLabel = `Dia ${day} de ${daysInMonth}`;
  return {
    headline: wholeMoneyValue(headlineCents),
    caption: isClosed ? "total do mês" : "previsão para o fim do mês",
    averageComparison: compareToAverage(headlineCents, monthly.average?.cents ?? null),
    elapsedPct: (day / daysInMonth) * 100,
    elapsedLabel,
    progressLabel: elapsedLabel + describeProgress(spentCents, projectedCents, isClosed),
    rows: toRows(sources, spentCents, projectedCents),
  };
}

function compareToAverage(
  cents: number | null,
  averageCents: number | null,
): MonthForecast["averageComparison"] {
  if (cents === null || averageCents === null || averageCents <= 0) return null;
  const percent = Math.round((cents / averageCents - 1) * 100);
  const isAbove = percent >= 0;
  return {
    label: `${Math.abs(percent)}% ${isAbove ? "acima" : "abaixo"} da média`,
    isAbove,
    average: wholeMoneyValue(averageCents),
  };
}

function describeProgress(spentCents: number, projectedCents: number | null, isClosed: boolean) {
  if (isClosed) return " · mês fechado";
  if (!projectedCents) return "";
  return ` · ${Math.round((spentCents / projectedCents) * 100)}% da previsão já saiu`;
}

function toRows(
  { pace, daysInMonth, isClosed, previousMonthLabel }: ForecastSources,
  spentCents: number,
  projectedCents: number | null,
): MonthForecast["rows"] {
  const day = pace.throughDay;
  const rows = [
    { label: isClosed ? "Gasto no mês" : "Gasto até hoje", value: wholeMoneyLabel(spentCents) },
    {
      label: "Média por dia",
      value: wholeMoneyLabel(roundToWholeUnits(spentCents / Math.max(day, 1))),
    },
    {
      label: `${previousMonthLabel} no mesmo dia`,
      value: describePreviousMonth(pace, spentCents),
    },
  ];
  if (isClosed) return rows;
  return [
    ...rows,
    {
      label: `Até o fim do mês (${daysInMonth - day} dias)`,
      value:
        projectedCents === null
          ? EMPTY_LABEL
          : `cerca de ${wholeMoneyLabel(Math.max(0, projectedCents - spentCents))}`,
    },
  ];
}

/** "R$ 500 (+R$ 100)": o acumulado do mês anterior no mesmo dia e a diferença. */
function describePreviousMonth({ previous, throughDay }: SpendingPace, spentCents: number): string {
  if (!previous || previous.accumulatedCents.length === 0) return EMPTY_LABEL;
  const sameDayCents = accumulatedAt(previous.accumulatedCents, throughDay);
  const changeCents = spentCents - sameDayCents;
  const change = `${changeCents >= 0 ? "+" : "−"}${wholeMoneyLabel(Math.abs(changeCents))}`;
  return `${wholeMoneyLabel(sameDayCents)} (${change})`;
}
