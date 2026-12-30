import { monthKeyInSaoPaulo } from "@/shared/dates";
import { leftoverLabel, monthName, wholeMoneyLabel } from "@/shared/format";
import type {
  DashboardResponse,
  HomeCashFlow,
  SpendingDailyResponse,
  SpendingMonthlyResponse,
} from "@/shared/schemas";

const MONTHS_IN_YEAR = 12;

interface CashFlowPoint {
  incomeCents: number;
  spentCents: number;
}

/** Entradas e saídas do mês, dia a dia, até hoje; `null` sem conta ou sem dia com dado. */
export function toMonthCashFlow(
  daily: SpendingDailyResponse,
  dashboard: DashboardResponse,
): HomeCashFlow | null {
  if (!daily.hasAccounts || daily.days.length === 0) return null;
  const flow = accumulate(daily.days);
  const projected = dashboard.monthSpending.data?.budget?.projectedCents ?? null;
  const projectedSpentCents = projected === null ? null : Math.max(projected, flow.spentCents);
  const projection =
    projectedSpentCents === null
      ? ""
      : ` Previsão de saídas no fim do mês: cerca de ${wholeMoneyLabel(projectedSpentCents)}.`;
  return {
    period: "month",
    pointCount: daily.daysInMonth,
    currentPoint: daily.throughDay,
    accumulatedIncomeCents: flow.accumulatedIncomeCents,
    accumulatedSpentCents: flow.accumulatedSpentCents,
    projectedSpentCents,
    balanceLabel: leftoverLabel(flow.incomeCents - flow.spentCents, wholeMoneyLabel),
    description: describeCashFlow(monthName(daily.month), flow) + projection,
  };
}

/** Entradas e saídas do ano, mês a mês, até o atual. Mês que o plano não mostra entra zerado. */
export function toYearCashFlow(monthly: SpendingMonthlyResponse, now: Date): HomeCashFlow | null {
  if (!monthly.hasAccounts) return null;
  const currentMonth = monthKeyInSaoPaulo(now);
  const year = currentMonth.slice(0, 4);
  const currentPoint = Number(currentMonth.slice(5));
  const rowByMonth = new Map(monthly.months.map((row) => [row.month, row]));
  const points = Array.from({ length: currentPoint }, (_, index) => {
    const row = rowByMonth.get(`${year}-${String(index + 1).padStart(2, "0")}`);
    return { incomeCents: row?.incomeCents ?? 0, spentCents: row?.spentCents ?? 0 };
  });
  const flow = accumulate(points);
  return {
    period: "year",
    pointCount: MONTHS_IN_YEAR,
    currentPoint,
    accumulatedIncomeCents: flow.accumulatedIncomeCents,
    accumulatedSpentCents: flow.accumulatedSpentCents,
    projectedSpentCents: null,
    balanceLabel: leftoverLabel(flow.incomeCents - flow.spentCents, wholeMoneyLabel),
    description: describeCashFlow(year, flow),
  };
}

function accumulate(points: CashFlowPoint[]) {
  let incomeCents = 0;
  let spentCents = 0;
  const accumulatedIncomeCents: number[] = [];
  const accumulatedSpentCents: number[] = [];
  for (const point of points) {
    incomeCents += point.incomeCents;
    spentCents += point.spentCents;
    accumulatedIncomeCents.push(incomeCents);
    // Estorno maior que o gasto deixaria a linha abaixo de zero.
    accumulatedSpentCents.push(Math.max(spentCents, 0));
  }
  return { incomeCents, spentCents, accumulatedIncomeCents, accumulatedSpentCents };
}

function describeCashFlow(periodName: string, { incomeCents, spentCents }: CashFlowPoint): string {
  const left = incomeCents - spentCents;
  return (
    `Entradas e saídas acumuladas em ${periodName}. Entrou ${wholeMoneyLabel(incomeCents)} e saiu ` +
    `${wholeMoneyLabel(spentCents)} até hoje; ${left >= 0 ? "sobraram" : "faltaram"} ` +
    `${wholeMoneyLabel(Math.abs(left))}.`
  );
}
