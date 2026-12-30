import { monthKeyInSaoPaulo } from "@/shared/dates";
import { leftoverLabel, monthName, wholeMoneyLabel } from "@/shared/format";
import type {
  DashboardResponse,
  HomeCashFlow,
  SpendingDailyResponse,
  SpendingMonthlyResponse,
} from "@/shared/schemas";
import { sinceFirstMovement } from "@/shared/spending";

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
    firstPoint: 1,
    currentPoint: daily.throughDay,
    accumulatedIncomeCents: flow.accumulatedIncomeCents,
    accumulatedSpentCents: flow.accumulatedSpentCents,
    projectedSpentCents,
    balanceLabel: leftoverLabel(flow.incomeCents - flow.spentCents, wholeMoneyLabel),
    description: describeCashFlow(monthName(daily.month), flow) + projection,
  };
}

/**
 * Entradas e saídas do ano, mês a mês, até o atual. Começa no primeiro mês com movimento que o
 * plano mostra: os meses antes dele não entram como zero.
 */
export function toYearCashFlow(monthly: SpendingMonthlyResponse, now: Date): HomeCashFlow | null {
  if (!monthly.hasAccounts) return null;
  const currentMonth = monthKeyInSaoPaulo(now);
  const year = currentMonth.slice(0, 4);
  const currentPoint = Number(currentMonth.slice(5));
  const months = sinceFirstMovement(monthly.months.filter(({ month }) => month.startsWith(year)));
  const firstPoint = months[0] ? Number(months[0].month.slice(5)) : currentPoint;
  const flow = accumulate(
    months.length > 0
      ? months.map(({ incomeCents, spentCents }) => ({
          incomeCents: incomeCents ?? 0,
          spentCents: spentCents ?? 0,
        }))
      : [{ incomeCents: 0, spentCents: 0 }],
  );
  const periodName =
    firstPoint === 1 ? year : `${year}, desde ${monthName(`${year}-${pad(firstPoint)}`)}`;
  return {
    period: "year",
    pointCount: MONTHS_IN_YEAR,
    firstPoint,
    currentPoint,
    accumulatedIncomeCents: flow.accumulatedIncomeCents,
    accumulatedSpentCents: flow.accumulatedSpentCents,
    projectedSpentCents: null,
    balanceLabel: leftoverLabel(flow.incomeCents - flow.spentCents, wholeMoneyLabel),
    description: describeCashFlow(periodName, flow),
  };
}

const pad = (month: number) => String(month).padStart(2, "0");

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
