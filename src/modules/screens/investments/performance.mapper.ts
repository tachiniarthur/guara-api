import {
  EMPTY_LABEL,
  changeDirection,
  shortMonthName,
  signedFixedPercentLabel,
  signedPercentLabel,
} from "@/shared/format";
import type {
  EvolutionQuery,
  EvolutionResponse,
  PerformanceScreenResponse,
} from "@/shared/schemas";
import { toNumber } from "./position-item";

const PERIOD_TITLES: Record<EvolutionQuery["period"], string> = {
  "6m": "Rentabilidade em 6 meses",
  "12m": "Rentabilidade em 12 meses",
  all: "Rentabilidade desde o início",
};

const MAX_MONTHS: Record<EvolutionQuery["period"], number> = {
  "6m": 6,
  "12m": 12,
  all: Number.POSITIVE_INFINITY,
};

/** A série diária reduzida ao último ponto de cada mês. */
export function toPerformanceScreen(evolution: EvolutionResponse): PerformanceScreenResponse {
  const { period } = evolution;
  const total = toNumber(evolution.returnPct);
  const lastPointByMonth = new Map(evolution.points.map((point) => [monthOf(point.date), point]));
  const months = [...lastPointByMonth.values()].slice(-MAX_MONTHS[period]);
  // Mais de um ano na tela: o mês leva o ano junto, senão "nov" se repete.
  const years = new Set(months.map(({ date }) => date.slice(0, 4)));
  const needsYear = months.length > 12 || (period === "all" && years.size > 1);
  return {
    period,
    title: PERIOD_TITLES[period],
    total: signedPercentLabel(total),
    totalDirection: changeDirection(total),
    cdiLabel: `CDI no período: ${signedPercentLabel(toNumber(evolution.cdiPct))}`,
    points: months.map(({ date, returnPct, cdiPct }) => ({
      label: needsYear ? `${shortMonthName(date)}/${date.slice(2, 4)}` : shortMonthName(date),
      portfolio: chartPercent(Number(returnPct)),
      cdi: chartPercent(toNumber(cdiPct)),
    })),
  };
}

function monthOf(day: string): string {
  return day.slice(0, 7);
}

function chartPercent(value: number | null) {
  return { value, formatted: value === null ? EMPTY_LABEL : signedFixedPercentLabel(value) };
}
