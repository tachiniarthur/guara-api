import { dateLabel, moneyLabel, percentLabel, shortDayLabel } from "@/shared/format";
import type { UnusualReason } from "@/shared/notifications/templates";
import type {
  Anomaly,
  AnomalyListResponse,
  BudgetSummaryResponse,
  HomePendingItem,
  Subscription,
  SubscriptionListResponse,
} from "@/shared/schemas";

type BudgetSummaryItem = BudgetSummaryResponse["items"][number];

const UNUSUAL_REASON_LABELS: Record<UnusualReason, string> = {
  amount: "valor muito acima do normal",
  night: "de madrugada",
  new_category: "categoria nova",
  duplicate: "possível cobrança duplicada",
};

const SPENDING_SOURCE = "Lobo Guará · Gastos";
const TOTAL_BUDGET_NAME = "Gasto do mês";

/**
 * "Precisa de você", do mais importante para o menos: compra fora do padrão, teto estourado,
 * teto perto do limite e assinatura que subiu.
 */
export function toPendingItems(
  anomalies: AnomalyListResponse,
  budgets: BudgetSummaryResponse,
  subscriptions: SubscriptionListResponse,
): HomePendingItem[] {
  const budgetsWith = (status: BudgetSummaryItem["status"]) =>
    budgets.items.filter((item) => item.status === status).map(toBudgetItem);
  return [
    ...anomalies.data.map(toAnomalyItem),
    ...budgetsWith("exceeded"),
    ...budgetsWith("attention"),
    ...subscriptions.data.flatMap(toSubscriptionItems),
  ];
}

function toAnomalyItem({ id, reasons, transaction }: Anomaly): HomePendingItem {
  const time = transaction.occurredAt ? ` às ${dateLabel(transaction.occurredAt, "HH:mm")}` : "";
  const reasonLabels = reasons.map((reason) => UNUSUAL_REASON_LABELS[reason]).join(", ");
  return {
    id: `anomaly-${id}`,
    kind: "anomaly",
    transactionId: transaction.id,
    isUrgent: true,
    title: `Compra de ${moneyLabel(transaction.amountCents)}${time}`,
    detail: `${transaction.merchantName ?? transaction.description} · ${reasonLabels}`,
    source: "Lobo Guará · Fora do padrão",
    reasons,
  };
}

function toBudgetItem(item: BudgetSummaryItem): HomePendingItem {
  const name = item.categoryName ?? TOTAL_BUDGET_NAME;
  return {
    id: `budget-${item.budget.id}`,
    kind: "budget",
    transactionId: null,
    isUrgent: false,
    title:
      item.status === "exceeded"
        ? `${name} passou do teto`
        : `${name} chegou a ${percentLabel(Number(item.usedPct ?? 0))} do teto`,
    detail: remainingLabel(item.remainingCents),
    source: SPENDING_SOURCE,
    reasons: [],
  };
}

function remainingLabel(remainingCents: number | null): string {
  if (remainingCents === null) return moneyLabel(null);
  return remainingCents >= 0
    ? `Faltam ${moneyLabel(remainingCents)} até o limite do mês`
    : `${moneyLabel(-remainingCents)} acima do limite do mês`;
}

/** Só a assinatura ativa que subiu de preço vira pendência. */
function toSubscriptionItems(subscription: Subscription): HomePendingItem[] {
  if (subscription.status !== "active" || !subscription.priceIncrease) return [];
  const increase = subscription.amountCents - subscription.priceIncrease.previousAmountCents;
  const amount = moneyLabel(subscription.amountCents);
  return [
    {
      id: `subscription-${subscription.id}`,
      kind: "subscription",
      transactionId: null,
      isUrgent: false,
      title: `${subscription.name} subiu ${moneyLabel(increase)}`,
      detail: subscription.nextChargeOn
        ? `Próxima cobrança de ${amount} em ${shortDayLabel(subscription.nextChargeOn)}`
        : `Cobrança de ${amount}`,
      source: SPENDING_SOURCE,
      reasons: [],
    },
  ];
}
