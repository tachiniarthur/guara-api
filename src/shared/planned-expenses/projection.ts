import { addMonthsToMonthKey, monthOfDay, monthsBetween } from "./months";

/**
 * Projeção dos gastos fixos dos próximos meses, TS puro. Só meses depois do atual: o mês atual
 * mostra sempre o que já foi gasto, nunca o previsto.
 *
 * - Assinatura mensal: todo mês, a partir do mês da próxima cobrança (sem ela, já no próximo).
 * - Assinatura anual: só no mês da próxima cobrança e a cada 12 meses (sem data, fica de fora).
 * - Gasto futuro: do mês de início ao de fim (sem fim, todos).
 */

export interface SubscriptionForProjection {
  id: string;
  name: string;
  categoryId: string | null;
  period: "monthly" | "yearly";
  amountCents: number;
  nextChargeOn: string | null;
}

export interface PlannedForProjection {
  id: string;
  name: string;
  categoryId: string | null;
  amountCents: number;
  /** "YYYY-MM". */
  startMonth: string;
  /** "YYYY-MM"; `null` = sem fim. */
  endMonth: string | null;
}

export interface ProjectionItem {
  kind: "subscription" | "planned";
  id: string;
  name: string;
  categoryId: string | null;
  amountCents: number;
}

export interface ProjectedMonth {
  month: string;
  totalCents: number;
  subscriptionsCents: number;
  plannedCents: number;
  items: ProjectionItem[];
}

function chargesIn(subscription: SubscriptionForProjection, month: string): boolean {
  const first = subscription.nextChargeOn ? monthOfDay(subscription.nextChargeOn) : null;
  if (subscription.period === "monthly") return first === null || month >= first;
  if (first === null) return false;
  const distance = monthsBetween(first, month);
  return distance >= 0 && distance % 12 === 0;
}

const inRange = (planned: PlannedForProjection, month: string) =>
  month >= planned.startMonth && (planned.endMonth === null || month <= planned.endMonth);

/** Os `count` meses depois de `currentMonth`, com os gastos fixos de cada um (maior primeiro). */
export function projectFixedExpenses(input: {
  currentMonth: string;
  count: number;
  subscriptions: readonly SubscriptionForProjection[];
  planned: readonly PlannedForProjection[];
}): ProjectedMonth[] {
  return Array.from({ length: input.count }, (_, index) => {
    const month = addMonthsToMonthKey(input.currentMonth, index + 1);
    const subscriptions: ProjectionItem[] = input.subscriptions
      .filter((subscription) => chargesIn(subscription, month))
      .map((subscription) => ({
        kind: "subscription",
        id: subscription.id,
        name: subscription.name,
        categoryId: subscription.categoryId,
        amountCents: subscription.amountCents,
      }));
    const planned: ProjectionItem[] = input.planned
      .filter((item) => inRange(item, month))
      .map((item) => ({
        kind: "planned",
        id: item.id,
        name: item.name,
        categoryId: item.categoryId,
        amountCents: item.amountCents,
      }));
    const sum = (items: ProjectionItem[]) =>
      items.reduce((total, item) => total + item.amountCents, 0);
    const subscriptionsCents = sum(subscriptions);
    const plannedCents = sum(planned);
    return {
      month,
      totalCents: subscriptionsCents + plannedCents,
      subscriptionsCents,
      plannedCents,
      items: [...planned, ...subscriptions].sort(
        (a, b) => b.amountCents - a.amountCents || a.name.localeCompare(b.name, "pt-BR"),
      ),
    };
  });
}
