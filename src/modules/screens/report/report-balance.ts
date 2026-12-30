import { capitalize, moneyLabel, moneyValue, monthName, wholeMoneyLabel } from "@/shared/format";
import type { ReportBalance, SpendingDailyResponse, Transaction } from "@/shared/schemas";
import { type ReportPeriod, dayNumber, toRangeLabel } from "./report-period";
import {
  type ReportUnit,
  shortDayLabel,
  shortUnitLabel,
  sumUnits,
  toClosingBalances,
} from "./report-units";

const MONTH_AXIS_DAYS = [1, 5, 10, 15, 20, 25];
/** Acima disto o eixo dos meses mostra um sim, um não. */
const MAX_AXIS_MONTHS = 6;
const TOP_INCOMES = 2;
const MAX_EVENT_LABEL = 22;

export interface BalanceSources {
  period: ReportPeriod;
  units: ReportUnit[];
  /** Saldo das contas; `null` quando nenhum banco informa. */
  accountsTotalCents: number | null;
  currentMonth: SpendingDailyResponse;
  /** O maior lançamento de cada dia, por sentido. */
  largestByDay: Transaction[];
}

/**
 * O saldo ponto a ponto, com a previsão do fim do mês. Sem o saldo das contas, a linha é a sobra
 * acumulada no período, que começa em zero.
 */
export function toReportBalance(sources: BalanceSources): ReportBalance {
  const { period, units, accountsTotalCents, currentMonth } = sources;
  const leftoverCents = sumUnits(units, "incomeCents") - sumUnits(units, "spentCents");
  const todayCents = accountsTotalCents ?? leftoverCents;
  const startCents = todayCents - sumUnits(units, "balanceChangeCents");
  const projection = toProjection(sources, todayCents);
  const forecastCents = projection.at(-1)?.balance.cents ?? null;
  const closing = toClosingBalances(units, todayCents);
  return {
    ...toTitles(period, accountsTotalCents !== null),
    stats: {
      start: { label: toStartLabel(period), value: moneyLabel(startCents) },
      today: { label: "Hoje", value: moneyLabel(todayCents) },
      outlook: toOutlook(sources, leftoverCents, forecastCents),
    },
    points: units.map((unit, index) => ({
      title: toPointTitle(unit, period),
      balance: moneyValue(closing[index] ?? todayCents),
    })),
    projection,
    events: toEvents(sources),
    axis: toAxis(sources),
    description: describe(sources, { startCents, todayCents, forecastCents }),
    projectionNote:
      forecastCents === null
        ? null
        : `Projeção até o dia ${currentMonth.daysInMonth}, sem novas entradas`,
    conclusion: toConclusion(period, (forecastCents ?? todayCents) - startCents, forecastCents),
  };
}

/** "Começou o mês" ou "Começou o período". */
export function toStartLabel({ id }: ReportPeriod): string {
  return id === "month" ? "Começou o mês" : "Começou o período";
}

function toTitles({ unit }: ReportPeriod, hasAccountsBalance: boolean) {
  if (!hasAccountsBalance) {
    return {
      title: "Sobra acumulada",
      subtitle: "O que entrou menos o que saiu, somado no período",
    };
  }
  return {
    title: unit === "day" ? "Saldo dia a dia" : "Saldo mês a mês",
    subtitle: "Sobe com o que entra e desce com o que sai",
  };
}

/** Só em "Este mês": o gasto médio por dia até o fim do mês, sem novas entradas. */
function toProjection(
  { period, units, currentMonth }: BalanceSources,
  todayCents: number,
): ReportBalance["projection"] {
  const { daysInMonth, throughDay } = currentMonth;
  if (period.id !== "month" || throughDay === 0) return [];
  const spentPerDay = sumUnits(units, "spentCents") / throughDay;
  return Array.from({ length: daysInMonth - throughDay }, (_, index) => ({
    title: `Dia ${throughDay + index + 1} (previsão)`,
    balance: moneyValue(Math.round(todayCents - spentPerDay * (index + 1))),
  }));
}

function toOutlook(
  { period, units, currentMonth }: BalanceSources,
  leftoverCents: number,
  forecastCents: number | null,
) {
  if (forecastCents !== null) {
    return {
      label: `Previsão dia ${currentMonth.daysInMonth}`,
      value: `≈ ${wholeMoneyLabel(forecastCents)}`,
    };
  }
  return {
    label: period.unit === "day" ? "Sobra por dia" : "Sobra por mês",
    value: wholeMoneyLabel(leftoverCents / Math.max(units.length, 1)),
  };
}

/** "5 nov", "Hoje, dia 23" (este mês), "Hoje" (7 dias), "Novembro 2026 (até hoje)". */
function toPointTitle({ key }: ReportUnit, { id, unit, to }: ReportPeriod): string {
  if (unit === "month") {
    const suffix = key === to.slice(0, 7) ? " (até hoje)" : "";
    return `${capitalize(monthName(key))} ${key.slice(0, 4)}${suffix}`;
  }
  if (key !== to) return shortDayLabel(key);
  return id === "month" ? `Hoje, dia ${dayNumber(key)}` : "Hoje";
}

/** As 2 maiores entradas e a maior saída em outro ponto, na ordem do gráfico. */
function toEvents({ period, units, largestByDay }: BalanceSources): ReportBalance["events"] {
  const rank = (field: "incomeCents" | "spentCents") =>
    units
      .map((unit, pointIndex) => ({ unit, pointIndex }))
      .filter(({ unit }) => unit[field] > 0)
      .sort((a, b) => b.unit[field] - a.unit[field]);
  const nameOf = (unit: ReportUnit, kind: "income" | "expense") => {
    if (period.unit === "month") return kind === "income" ? "Mais entrou" : "Mais saiu";
    const direction = kind === "income" ? "credit" : "debit";
    const largest = largestByDay.find(
      (transaction) => transaction.occurredOn === unit.key && transaction.direction === direction,
    );
    if (!largest) return kind === "income" ? "Entradas" : "Saídas";
    return truncate(largest.merchantName ?? largest.description);
  };
  const incomes = rank("incomeCents").slice(0, TOP_INCOMES);
  const expense = rank("spentCents").find(
    ({ pointIndex }) => !incomes.some((income) => income.pointIndex === pointIndex),
  );
  return [
    ...incomes.map((income) => ({ ...income, kind: "income" as const })),
    ...(expense ? [{ ...expense, kind: "expense" as const }] : []),
  ]
    .sort((a, b) => a.pointIndex - b.pointIndex)
    .map(({ unit, pointIndex, kind }) => ({ pointIndex, kind, label: nameOf(unit, kind) }));
}

function truncate(text: string): string {
  return text.length > MAX_EVENT_LABEL ? `${text.slice(0, MAX_EVENT_LABEL - 1)}…` : text;
}

function toAxis({ period, units, currentMonth }: BalanceSources): ReportBalance["axis"] {
  if (units.length === 0) return [];
  const lastIndex = units.length - 1;
  if (period.id === "month") {
    const days = [...MONTH_AXIS_DAYS, currentMonth.daysInMonth]
      // Longe o bastante de "hoje" para os rótulos não se encostarem.
      .filter((day) => Math.abs(day - 1 - lastIndex) >= 2)
      .map((day) => ({ pointIndex: day - 1, label: String(day), isToday: false }));
    return [...days, { pointIndex: lastIndex, label: "hoje", isToday: true }];
  }
  if (period.unit === "day") {
    return units.map(({ key }, pointIndex) => {
      const isToday = key === period.to;
      return { pointIndex, label: isToday ? "hoje" : String(dayNumber(key)), isToday };
    });
  }
  const step = units.length > MAX_AXIS_MONTHS ? 2 : 1;
  return units
    .map((unit, pointIndex) => ({ pointIndex, label: shortUnitLabel(unit), isToday: false }))
    .filter(({ pointIndex }) => (lastIndex - pointIndex) % step === 0);
}

function describe(
  { period, accountsTotalCents, currentMonth }: BalanceSources,
  cents: { startCents: number; todayCents: number; forecastCents: number | null },
): string {
  const subject = accountsTotalCents === null ? "Sobra acumulada" : "Saldo";
  const forecast =
    cents.forecastCents === null
      ? ""
      : `; previsão de ${wholeMoneyLabel(cents.forecastCents)} no dia ${currentMonth.daysInMonth}`;
  return `${subject} de ${toRangeLabel(period)}: começou em ${wholeMoneyLabel(cents.startCents)} e está em ${wholeMoneyLabel(cents.todayCents)}${forecast}.`;
}

function toConclusion(
  { id }: ReportPeriod,
  changeCents: number,
  forecastCents: number | null,
): ReportBalance["conclusion"] {
  const side = changeCents >= 0 ? "acima" : "abaixo";
  return [
    {
      text: forecastCents === null ? "O saldo está " : "O saldo deve fechar ",
      isEmphasized: false,
    },
    { text: `${wholeMoneyLabel(Math.abs(changeCents))} ${side}`, isEmphasized: true },
    { text: ` do começo do ${id === "month" ? "mês" : "período"}.`, isEmphasized: false },
  ];
}
