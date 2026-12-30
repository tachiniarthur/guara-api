import {
  EMPTY_LABEL,
  capitalize,
  monthName,
  roundToWholeUnits,
  shortMonthName,
  wholeMoneyLabel,
  wholeMoneyValue,
} from "@/shared/format";
import type {
  MonthlyTotals,
  SpendingDailyResponse,
  SpendingMonthlyResponse,
  SpendingPace,
  TextPart,
  WeekdayAverages,
} from "@/shared/schemas";
import { sinceFirstMovement } from "@/shared/spending";

/** O mês mais antigo que o plano mostra ou o primeiro com lançamentos. */
const NO_PREVIOUS_MONTHS = "Sem meses anteriores para comparar.";

const WEEKDAYS = [
  { label: "dom", name: "Dom", longName: "domingo" },
  { label: "seg", name: "Seg", longName: "segunda" },
  { label: "ter", name: "Ter", longName: "terça" },
  { label: "qua", name: "Qua", longName: "quarta" },
  { label: "qui", name: "Qui", longName: "quinta" },
  { label: "sex", name: "Sex", longName: "sexta" },
  { label: "sáb", name: "Sáb", longName: "sábado" },
] as const;
const HIGHLIGHTED_WEEKDAYS = 2;

/** Gasto acumulado até um dia; mês mais curto que o dia pedido vale o do último dia. */
export function accumulatedAt(accumulatedCents: readonly number[], day: number): number {
  return accumulatedCents[Math.min(day, accumulatedCents.length) - 1] ?? 0;
}

/** Ritmo do mês: gasto acumulado dia a dia contra o mês anterior. */
export function toSpendingPace(
  current: SpendingDailyResponse,
  previous: SpendingDailyResponse | null,
  isClosed: boolean,
): SpendingPace {
  const series = toPaceSeries(current);
  const previousSeries = previous && toPaceSeries(previous);
  const { throughDay } = current;
  const spentCents = accumulatedAt(series.accumulatedCents, throughDay);
  const period = isClosed ? "no mês" : `até o dia ${throughDay}`;
  const summary = `Gasto acumulado dia a dia. ${series.label}: ${wholeMoneyLabel(spentCents)} ${period}.`;
  if (!previousSeries) {
    return {
      throughDay,
      current: series,
      previous: null,
      description: summary,
      footer: [plain(NO_PREVIOUS_MONTHS)],
    };
  }
  const sameDayCents = accumulatedAt(previousSeries.accumulatedCents, throughDay);
  const closedCents = previousSeries.accumulatedCents.at(-1) ?? 0;
  return {
    throughDay,
    current: series,
    previous: previousSeries,
    description:
      `${summary} ${previousSeries.label}, no mesmo dia: ${wholeMoneyLabel(sameDayCents)}; ` +
      `fechou em ${wholeMoneyLabel(closedCents)}.`,
    footer: describePaceChange(spentCents - sameDayCents, previousSeries.label.toLowerCase()),
  };
}

/** Total de cada mês até o mostrado, com a média dos fechados e a previsão do que está em curso. */
export function toMonthlyTotals(
  monthly: SpendingMonthlyResponse,
  current: SpendingDailyResponse,
  isClosed: boolean,
): MonthlyTotals {
  const months = monthly.months.flatMap(({ month, spentCents }) =>
    spentCents === null
      ? []
      : [
          {
            month,
            label: shortMonthName(month),
            name: capitalize(shortMonthName(month)),
            spent: wholeMoneyValue(roundToWholeUnits(spentCents)),
          },
        ],
  );
  const totals = months.map((month) => month.spent.cents ?? 0);
  const closed = sinceFirstMovement(monthly.months.slice(0, -1));
  const averageCents = averageOf(
    closed.map(({ spentCents }) => roundToWholeUnits(spentCents ?? 0)),
  );
  const projectedCents = months.length === 0 || isClosed ? null : project(totals.at(-1)!, current);
  const currentName = monthName(current.month);
  return {
    months,
    average: averageCents === null ? null : wholeMoneyValue(averageCents),
    averageLabel:
      closed.length > 0
        ? `Média de ${shortMonthName(closed[0]!.month)} a ${shortMonthName(closed.at(-1)!.month)}`
        : "Média",
    projected: projectedCents === null ? null : wholeMoneyValue(projectedCents),
    projectedLabel: `Previsão de ${currentName}`,
    description:
      `Gasto por mês: ${months.map((month) => `${month.name} ${month.spent.formatted}`).join(", ")}` +
      (projectedCents === null
        ? "."
        : `; previsão de ${currentName} ${wholeMoneyLabel(projectedCents)}.`) +
      (averageCents === null ? "" : ` Média dos meses fechados ${wholeMoneyLabel(averageCents)}.`),
    footer: describeClosing({
      monthLabel: capitalize(currentName),
      closingCents: isClosed ? (totals.at(-1) ?? null) : projectedCents,
      averageCents,
      isClosed,
    }),
  };
}

/**
 * Gasto médio por dia da semana nos meses fechados: dia sem gasto conta como zero; mês inteiro sem
 * movimento é de antes do histórico e fica de fora.
 */
export function toWeekdayAverages(closedMonths: readonly SpendingDailyResponse[]): WeekdayAverages {
  const months = closedMonths.filter(hasMovement);
  const totals = WEEKDAYS.map(() => ({ spentCents: 0, dayCount: 0 }));
  for (const { month, days } of months) {
    for (const { day, spentCents } of days) {
      const date = new Date(`${month}-${String(day).padStart(2, "0")}T12:00:00Z`);
      const total = totals[date.getUTCDay()]!;
      total.spentCents += Math.max(spentCents, 0);
      total.dayCount += 1;
    }
  }
  const averages = totals.map(({ spentCents, dayCount }) =>
    dayCount === 0 ? 0 : roundToWholeUnits(spentCents / dayCount),
  );
  return {
    days: WEEKDAYS.map(({ label, name }, index) => ({
      label,
      name,
      average: wholeMoneyValue(averages[index]!),
    })),
    description: `Gasto médio por dia da semana: ${WEEKDAYS.map(
      ({ longName }, index) => `${longName} ${wholeMoneyLabel(averages[index]!)}`,
    ).join(", ")}.`,
    footer: months.length === 0 ? [plain(NO_PREVIOUS_MONTHS)] : describeTopWeekdays(averages),
  };
}

function hasMovement({ days }: SpendingDailyResponse): boolean {
  return days.some(({ incomeCents, spentCents }) => incomeCents !== 0 || spentCents !== 0);
}

function toPaceSeries({ month, days }: SpendingDailyResponse) {
  let totalCents = 0;
  return {
    label: capitalize(monthName(month)),
    accumulatedCents: days.map(({ spentCents }) => {
      totalCents += spentCents;
      // Estorno maior que o gasto deixaria a linha abaixo de zero.
      return roundToWholeUnits(Math.max(totalCents, 0));
    }),
  };
}

function averageOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return roundToWholeUnits(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/** O ritmo por dia até hoje, levado até o fim do mês. */
function project(spentCents: number, { throughDay, daysInMonth }: SpendingDailyResponse): number {
  if (throughDay === 0 || throughDay >= daysInMonth) return spentCents;
  return roundToWholeUnits((spentCents / throughDay) * daysInMonth);
}

function describePaceChange(changeCents: number, previousName: string): TextPart[] {
  if (changeCents === 0) return [plain(`Igual a ${previousName} no mesmo dia.`)];
  const side = changeCents > 0 ? "acima" : "abaixo";
  return [
    emphasized(`${wholeMoneyLabel(Math.abs(changeCents))} ${side}`),
    plain(` de ${previousName} no mesmo dia.`),
  ];
}

interface Closing {
  monthLabel: string;
  /** O total do mês fechado ou a previsão do que está em curso. */
  closingCents: number | null;
  averageCents: number | null;
  isClosed: boolean;
}

function describeClosing({
  monthLabel,
  closingCents,
  averageCents,
  isClosed,
}: Closing): TextPart[] {
  if (closingCents === null) return [plain(EMPTY_LABEL)];
  return [
    plain(isClosed ? `${monthLabel} fechou em ` : `${monthLabel} deve fechar perto de `),
    emphasized(wholeMoneyLabel(closingCents)),
    plain(describeAgainstAverage(closingCents, averageCents)),
  ];
}

function describeAgainstAverage(cents: number, averageCents: number | null): string {
  if (!averageCents) return ".";
  const percent = Math.round((cents / averageCents - 1) * 100);
  if (percent === 0) return ", na média dos últimos meses.";
  return `, ${Math.abs(percent)}% ${percent > 0 ? "acima" : "abaixo"} da média dos últimos meses.`;
}

function describeTopWeekdays(averages: readonly number[]): TextPart[] {
  const totalCents = averages.reduce((sum, value) => sum + value, 0);
  if (totalCents === 0) return [plain(EMPTY_LABEL)];
  const top = averages
    .map((cents, index) => ({ cents, name: WEEKDAYS[index]!.longName }))
    .sort((a, b) => b.cents - a.cents)
    .slice(0, HIGHLIGHTED_WEEKDAYS);
  const topCents = top.reduce((sum, day) => sum + day.cents, 0);
  return [
    plain(`${capitalize(top.map((day) => day.name).join(" e "))} concentram `),
    emphasized(`${Math.round((topCents / totalCents) * 100)}%`),
    plain(" do gasto médio da semana."),
  ];
}

const plain = (text: string): TextPart => ({ text, isEmphasized: false });
const emphasized = (text: string): TextPart => ({ text, isEmphasized: true });
