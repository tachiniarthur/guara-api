import { dayKeyInSaoPaulo, monthKeyInSaoPaulo } from "@/shared/dates";
import {
  countLabel,
  dateLabel,
  moneyLabel,
  moneyValue,
  monthLabels,
  monthName,
  percentLabel,
} from "@/shared/format";
import type {
  Subscription,
  SubscriptionCalendarScreenResponse,
  SubscriptionItem,
  SubscriptionListResponse,
  SubscriptionsScreenResponse,
} from "@/shared/schemas";
import {
  chargesInMonth,
  dayCountOf,
  groupByDay,
  monthsFrom,
  toCalendarMonth,
  toCalendarNote,
} from "./subscription-calendar";
import {
  MONTHS_IN_YEAR,
  type SubscriptionLabelSources,
  chargeDayLabel,
  increaseCentsOf,
  periodLabel,
  subscriptionDetailLabel,
  yearlyIncreaseCents,
} from "./subscription-labels";

/** O mês atual e os 11 seguintes. */
const CALENDAR_MONTHS = 12;

export function toSubscriptionsScreen(
  { data, monthlyTotalCents }: SubscriptionListResponse,
  sources: SubscriptionLabelSources,
  now: Date,
): SubscriptionsScreenResponse {
  const month = monthKeyInSaoPaulo(now);
  const charges = chargesInMonth(data, month);
  const averageCents = data.length === 0 ? null : Math.round(monthlyTotalCents / data.length);
  return {
    items: data.map((subscription) => toItem(subscription, sources)),
    stats: {
      activeCount: data.length,
      monthlyTotal: moneyValue(monthlyTotalCents),
      yearlyTotal: moneyValue(monthlyTotalCents * MONTHS_IN_YEAR),
      average: moneyValue(averageCents),
    },
    calendar: {
      month: monthLabels(month),
      dayCount: dayCountOf(month),
      days: groupByDay(charges).map(({ day, charges: dayCharges }) => ({
        day,
        description: `${day} de ${monthName(month)}: ${dayCharges
          .map(({ subscription }) => subscription.name)
          .join(", ")}`,
      })),
      note: toCalendarNote(charges, month),
    },
    tip: toTip(data, monthlyTotalCents),
  };
}

export function toSubscriptionCalendarScreen(
  { data }: SubscriptionListResponse,
  now: Date,
): SubscriptionCalendarScreenResponse {
  const today = dayKeyInSaoPaulo(now);
  return {
    todayNote:
      `Hoje é ${dateLabel(now, "dd/MM")}. As próximas cobranças são estimadas pela última de ` +
      "cada assinatura.",
    months: monthsFrom(monthKeyInSaoPaulo(now), CALENDAR_MONTHS).map((month) =>
      toCalendarMonth(data, month, today),
    ),
  };
}

function toItem(subscription: Subscription, sources: SubscriptionLabelSources): SubscriptionItem {
  const { id, name, nextChargeOn, amountCents, period, priceIncrease } = subscription;
  return {
    id,
    name,
    detail: subscriptionDetailLabel(subscription, sources),
    nextChargeLabel: nextChargeOn
      ? `Próxima cobrança em ${chargeDayLabel(nextChargeOn)}`
      : "Sem data prevista",
    amount: moneyValue(amountCents),
    periodLabel: periodLabel(period),
    priceIncreaseLabel:
      priceIncrease && `Subiu de ${moneyLabel(priceIncrease.previousAmountCents)}`,
  };
}

/** O maior aumento de preço; sem aumento, o peso das assinaturas no ano. */
function toTip(
  subscriptions: readonly Subscription[],
  monthlyTotalCents: number,
): SubscriptionsScreenResponse["tip"] {
  if (subscriptions.length === 0) return null;
  const [mostRaised] = subscriptions
    .filter((subscription) => subscription.priceIncrease !== null)
    .sort((a, b) => increaseCentsOf(b) - increaseCentsOf(a));
  if (mostRaised?.priceIncrease) {
    const { id, name, amountCents, priceIncrease } = mostRaised;
    return {
      text:
        `${name} subiu ${percentLabel(Number(priceIncrease.pct))}, de ` +
        `${moneyLabel(priceIncrease.previousAmountCents)} para ${moneyLabel(amountCents)}. ` +
        `No ano, são ${moneyLabel(yearlyIncreaseCents(mostRaised))} a mais.`,
      subscriptionId: id,
    };
  }
  return {
    text:
      `${subscriptionsTotalLabel(subscriptions.length, monthlyTotalCents, "Sua assinatura soma")} por mês, ` +
      `${moneyLabel(monthlyTotalCents * MONTHS_IN_YEAR)} por ano. ` +
      "Quer ver quanto sobraria cortando uma?",
    subscriptionId: null,
  };
}

/** "Suas 5 assinaturas somam R$ 154,90"; com uma só, começa por `singleText`. */
export function subscriptionsTotalLabel(
  count: number,
  monthlyTotalCents: number,
  singleText: string,
): string {
  const start =
    count === 1 ? singleText : `Suas ${countLabel(count, "assinatura", "assinaturas")} somam`;
  return `${start} ${moneyLabel(monthlyTotalCents)}`;
}
