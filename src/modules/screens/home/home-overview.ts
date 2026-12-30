import {
  EMPTY_LABEL,
  countLabel,
  moneyLabel,
  moneyValue,
  percentLabel,
  percentValue,
  shortDayLabel,
  signedPercentLabel,
  wholeMoneyValue,
  withSign,
} from "@/shared/format";
import type {
  AllocationResponse,
  DashboardResponse,
  GoalListResponse,
  HomeOverview,
} from "@/shared/schemas";

/** Os quatro cards da visão geral: investimentos, cobranças, metas e alertas de preço. */
export function toOverview(
  dashboard: DashboardResponse,
  allocation: AllocationResponse,
  goals: GoalListResponse,
  monthName: string,
): HomeOverview {
  return {
    investments: toInvestments(dashboard, allocation, monthName),
    charges: toCharges(dashboard),
    goals: toGoals(dashboard, goals),
    priceAlerts: toPriceAlerts(dashboard),
  };
}

function toInvestments(
  dashboard: DashboardResponse,
  allocation: AllocationResponse,
  monthName: string,
): HomeOverview["investments"] {
  const netWorth = dashboard.netWorth.data;
  return {
    total: moneyValue(netWorth?.investedCents ?? null),
    caption: monthChangeLabel(
      netWorth?.investedCents ?? 0,
      netWorth?.investmentsMonthChangeCents ?? null,
      monthName,
    ),
    allocation: allocation.items
      .filter((item) => Number(item.currentPct) > 0)
      .map((item) => ({
        assetClass: item.assetClass,
        label: item.label,
        share: percentValue(Number(item.currentPct)),
      })),
  };
}

/** "+R$ 120,00 em novembro (+1,2%)"; sem a foto do mês anterior, "—". */
function monthChangeLabel(
  investedCents: number,
  changeCents: number | null,
  monthName: string,
): string {
  if (changeCents === null) return EMPTY_LABEL;
  const change = withSign(changeCents, moneyLabel(Math.abs(changeCents)));
  const initialCents = investedCents - changeCents;
  const percent =
    initialCents === 0 ? "" : ` (${signedPercentLabel((changeCents / initialCents) * 100)})`;
  return `${change} em ${monthName}${percent}`;
}

function toCharges(dashboard: DashboardResponse): HomeOverview["charges"] {
  const subscriptions = dashboard.upcomingSubscriptions.data;
  return {
    monthlyTotal: moneyValue(subscriptions?.monthlyTotalCents ?? null),
    caption: subscriptions
      ? `por mês em ${countLabel(subscriptions.activeCount, "assinatura", "assinaturas")}`
      : EMPTY_LABEL,
    items: (subscriptions?.items ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      date: item.nextChargeOn,
      dateLabel: shortDayLabel(item.nextChargeOn),
      amount: moneyValue(item.amountCents),
    })),
  };
}

/** O total soma todas as metas; o destaque é a de prazo mais próximo. */
function toGoals(dashboard: DashboardResponse, goals: GoalListResponse): HomeOverview["goals"] {
  const count = goals.data.length;
  const savedCents = goals.data.reduce((sum, goal) => sum + (goal.progress.currentCents ?? 0), 0);
  const main = dashboard.goals.data?.items[0];
  return {
    saved: moneyValue(count === 0 ? null : savedCents),
    caption: `guardados em ${countLabel(count, "meta", "metas")}`,
    main: main
      ? {
          name: main.name,
          progressPct: Math.round(Number(main.pct ?? 0)),
          saved: wholeMoneyValue(main.currentCents),
          target: wholeMoneyValue(main.targetCents),
        }
      : null,
  };
}

function toPriceAlerts(dashboard: DashboardResponse): HomeOverview["priceAlerts"] {
  const alerts = dashboard.priceAlerts.data;
  const nearest = alerts?.nearTarget[0];
  return {
    countLabel: alerts ? countLabel(alerts.activeCount, "ativo", "ativos") : EMPTY_LABEL,
    caption: "vigiados para você",
    nearest: nearest ? toNearestAlert(nearest) : null,
  };
}

function toNearestAlert(
  alert: NonNullable<DashboardResponse["priceAlerts"]["data"]>["nearTarget"][number],
): NonNullable<HomeOverview["priceAlerts"]["nearest"]> {
  const distance = Math.abs(Number(alert.distancePct));
  const target = moneyLabel(alert.targetPriceCents, alert.currency);
  const current = moneyLabel(alert.currentPriceCents, alert.currency);
  return {
    symbol: alert.symbol,
    direction: alert.direction,
    directionLabel: alert.direction === "sell" ? "venda" : "compra",
    distanceLabel: `Faltam ${percentLabel(distance)}`,
    progressPct: Math.max(0, Math.round(100 - distance)),
    condition: `${alert.direction === "sell" ? "Quando subir a" : "Quando cair a"} ${target} · agora ${current}`,
  };
}
