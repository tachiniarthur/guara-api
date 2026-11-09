import type { AccountBalances } from "@/modules/accounts/accounts.service";
import type { ConnectionsSummary } from "@/modules/connections/connections.service";
import type {
  BudgetSummaryResponse,
  DashboardResponse,
  Goal,
  PriceAlert,
  SubscriptionListResponse,
} from "@/shared/schemas";

type Data<K extends keyof DashboardResponse> = NonNullable<
  Extract<DashboardResponse[K], { data: unknown }>["data"]
>;

/** Pontos da evolução da carteira, em ordem de data. */
interface EvolutionPoint {
  date: string;
  valueCents: number;
}

/**
 * Variação dos investimentos no mês: último ponto contra a foto do fim do mês anterior (o último
 * ponto antes do dia 1). `null` sem essa foto (carteira começou neste mês ou sem pontos).
 */
export function investmentsMonthChange(points: EvolutionPoint[], today: string): number | null {
  const monthStart = `${today.slice(0, 7)}-01`;
  const before = points.filter((point) => point.date < monthStart);
  const baseline = before[before.length - 1];
  const last = points[points.length - 1];
  if (!baseline || !last || last.date < monthStart) return null;
  return last.valueCents - baseline.valueCents;
}

/** Metas: total, atingidas e as três de prazo mais próximo ainda abertas. */
export function goalsBlock(goals: Goal[]): Data<"goals"> {
  const open = goals
    .filter((goal) => goal.progress.achieved !== true)
    .sort((a, b) => (a.targetDate < b.targetDate ? -1 : a.targetDate > b.targetDate ? 1 : 0));
  return {
    count: goals.length,
    achieved: goals.filter((goal) => goal.progress.achieved === true).length,
    items: open.slice(0, 3).map((goal) => ({
      id: goal.id,
      name: goal.name,
      targetCents: goal.targetCents,
      targetDate: goal.targetDate,
      currentCents: goal.progress.currentCents,
      pct: goal.progress.pct,
    })),
  };
}

/** Alertas ativos com cotação, do mais perto ao mais longe do alvo (até 3). */
export function priceAlertsBlock(alerts: PriceAlert[], activeCount: number): Data<"priceAlerts"> {
  const near = alerts
    .flatMap((alert) =>
      alert.status === "active" && alert.currentPriceCents !== null && alert.distancePct !== null
        ? [{ alert, currentPriceCents: alert.currentPriceCents, distancePct: alert.distancePct }]
        : [],
    )
    .sort((a, b) => Math.abs(Number(a.distancePct)) - Math.abs(Number(b.distancePct)));
  return {
    activeCount,
    nearTarget: near.slice(0, 3).map(({ alert, currentPriceCents, distancePct }) => ({
      id: alert.id,
      symbol: alert.symbol,
      micCode: alert.micCode,
      currency: alert.currency,
      assetName: alert.assetName,
      direction: alert.direction,
      targetPriceCents: alert.targetPriceCents,
      currentPriceCents,
      distancePct,
    })),
  };
}

/**
 * Patrimônio: investimentos + bens + saldo das contas. Sem conta, só os dois primeiros; com conta
 * sem saldo informado, o total fica `null` (não some uma parte que falta).
 */
export function netWorthTotal(
  investmentsAndBelongingsCents: number,
  balances: AccountBalances | null,
): { accountsCents: number | null; totalCents: number | null } {
  if (!balances) return { accountsCents: null, totalCents: investmentsAndBelongingsCents };
  const hasDeposits = balances.accounts.some((account) => account.type !== "credit_card");
  if (!hasDeposits) return { accountsCents: null, totalCents: investmentsAndBelongingsCents };
  if (balances.totalCents === null) return { accountsCents: null, totalCents: null };
  return {
    accountsCents: balances.totalCents,
    totalCents: investmentsAndBelongingsCents + balances.totalCents,
  };
}

/** Contas e cartões com os totais do C1. */
export function accountsBlock(balances: AccountBalances): Data<"accounts"> {
  return {
    totalCents: balances.totalCents,
    cardBillsCents: balances.cardBillsCents,
    items: balances.accounts.map((account) => ({
      id: account.id,
      type: account.type,
      name: account.name,
      institutionName: account.institutionName,
      maskedNumber: account.maskedNumber,
      balanceCents: account.balanceCents,
      balanceUpdatedAt: account.balanceUpdatedAt,
    })),
  };
}

/** Gasto do mês (E06) e o teto total do mês (E08), se houver. */
export function monthSpendingBlock(
  month: string,
  spentCents: number,
  budgets: BudgetSummaryResponse,
): Data<"monthSpending"> {
  const total = budgets.items.find((item) => item.budget.categoryId === null);
  return {
    month,
    spentCents,
    budget:
      total && total.remainingCents !== null && total.usedPct !== null && total.status !== null
        ? {
            id: total.budget.id,
            limitCents: total.budget.limitCents,
            remainingCents: total.remainingCents,
            usedPct: total.usedPct,
            projectedCents: total.projectedCents,
            status: total.status,
          }
        : null,
  };
}

/** Assinaturas ativas: quantas, o total por mês e as próximas três cobranças a partir de hoje. */
export function upcomingSubscriptionsBlock(
  list: SubscriptionListResponse,
  today: string,
): Data<"upcomingSubscriptions"> {
  const active = list.data.filter((item) => item.status === "active");
  const upcoming = active
    .flatMap((item) =>
      item.nextChargeOn !== null && item.nextChargeOn >= today
        ? [{ item, nextChargeOn: item.nextChargeOn }]
        : [],
    )
    .sort((a, b) =>
      a.nextChargeOn < b.nextChargeOn ? -1 : a.nextChargeOn > b.nextChargeOn ? 1 : 0,
    );
  return {
    activeCount: active.length,
    monthlyTotalCents: list.monthlyTotalCents,
    items: upcoming.slice(0, 3).map(({ item, nextChargeOn }) => ({
      id: item.id,
      name: item.name,
      amountCents: item.amountCents,
      period: item.period,
      nextChargeOn,
    })),
  };
}

/** Card "conecte seus bancos": o resumo das conexões do C1. */
export function connectBanksBlock(summary: ConnectionsSummary): Data<"connectBanks"> {
  return {
    connected: summary.connected,
    needsAttention: summary.needsAttention,
    nextConsentExpiresAt: summary.nextConsentExpiresAt,
    lastSyncedAt: summary.lastSyncedAt,
  };
}
