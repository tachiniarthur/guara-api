import { addMonthsToDayKey, monthKeyInSaoPaulo } from "@/shared/dates";
import {
  EMPTY_LABEL,
  dayLabel,
  moneyLabel,
  moneyValue,
  monthName,
  plainAmountLabel,
  shortDayLabel,
  shortMonthName,
  signedPercentLabel,
} from "@/shared/format";
import type {
  Subscription,
  SubscriptionDetailScreenResponse,
  SubscriptionListResponse,
} from "@/shared/schemas";
import { chargeReferenceDay, chargesInMonth } from "./subscription-calendar";
import {
  MONTHS_IN_YEAR,
  type SubscriptionLabelSources,
  increaseCentsOf,
  periodLabel,
  subscriptionAccountLabel,
  subscriptionDetailLabel,
  yearlyIncreaseCents,
} from "./subscription-labels";
import { subscriptionsTotalLabel } from "./subscriptions-screen.mapper";

const RECENT_CHARGES = 4;

export interface SubscriptionDetailSources extends SubscriptionLabelSources {
  subscription: Subscription;
  charges: ReadonlyArray<{ occurredOn: string; amountCents: number }>;
  /** Meses do histórico (YYYY-MM) que o plano mostra, do mais antigo ao atual. */
  months: readonly string[];
  /** As ativas, para a dica. */
  active: SubscriptionListResponse;
}

export function toSubscriptionDetailScreen(
  sources: SubscriptionDetailSources,
  now: Date,
): SubscriptionDetailScreenResponse {
  const { subscription, active } = sources;
  const { id, name, period, status, amountCents, monthlyAmountCents } = subscription;
  // Parada não tem próxima cobrança.
  const nextChargeOn = isActive(subscription) ? subscription.nextChargeOn : null;
  return {
    id,
    name,
    detail: subscriptionDetailLabel(subscription, sources),
    accountLabel: subscriptionAccountLabel(subscription, sources),
    scheduleLabel: scheduleLabel(subscription),
    period,
    status,
    amount: moneyValue(amountCents),
    nextChargeLabel: nextChargeOn ? dayLabel(nextChargeOn) : EMPTY_LABEL,
    yearlyTotal: moneyValue(monthlyAmountCents * MONTHS_IN_YEAR),
    yearlyNote: subscription.priceIncrease ? "com o novo preço" : "no preço atual",
    priceIncrease: toPriceIncrease(subscription),
    history: toHistory(sources, now),
    cancelSteps: [
      `Abra o app ou o site do ${name} e entre na sua conta.`,
      "Procure a área de assinatura ou pagamento e escolha cancelar.",
      nextChargeOn
        ? `Cancele antes de ${dayLabel(nextChargeOn, "dd/MM")} para não pagar a próxima cobrança.`
        : "Cancele antes da próxima cobrança.",
    ],
    tip: toTip(active),
  };
}

/** "todo dia 8" na mensal; "todo ano em 8 de nov" na anual. */
function scheduleLabel(subscription: Subscription): string | null {
  const reference = chargeReferenceDay(subscription);
  if (reference === null || !isActive(subscription)) return null;
  return subscription.period === "yearly"
    ? `todo ano em ${shortDayLabel(reference)}`
    : `todo dia ${subscription.chargeDay ?? dayLabel(reference, "d")}`;
}

function isActive({ status }: Subscription): boolean {
  return status === "active";
}

function toPriceIncrease(
  subscription: Subscription,
): SubscriptionDetailScreenResponse["priceIncrease"] {
  const { priceIncrease, amountCents, period } = subscription;
  if (priceIncrease === null) return null;
  return {
    label: `Subiu ${moneyLabel(increaseCentsOf(subscription))}`,
    previous: moneyValue(priceIncrease.previousAmountCents),
    current: moneyValue(amountCents),
    periodLabel: periodLabel(period),
    percentLabel: signedPercentLabel(Number(priceIncrease.pct)),
    since: dayLabel(priceIncrease.changedOn),
    yearlyNote: `No ano, são ${moneyLabel(yearlyIncreaseCents(subscription))} a mais do que você pagava.`,
  };
}

/** Os últimos meses e, quando cobra no mês que vem, a cobrança prevista. */
function toHistory(
  { subscription, charges, months }: SubscriptionDetailSources,
  now: Date,
): SubscriptionDetailScreenResponse["history"] {
  const nextMonth = addMonthsToDayKey(`${monthKeyInSaoPaulo(now)}-01`, 1).slice(0, 7);
  const hasForecast =
    isActive(subscription) && chargesInMonth([subscription], nextMonth).length > 0;
  const past = months.map((month) => ({
    month,
    cents: charges
      .filter(({ occurredOn }) => occurredOn.startsWith(month))
      .reduce((sum, { amountCents }) => sum + amountCents, 0),
  }));
  const all = hasForecast ? [...past, { month: nextMonth, cents: subscription.amountCents }] : past;
  const totalCents = past.reduce((sum, { cents }) => sum + cents, 0);
  const period = months.length === 1 ? "Este mês" : `Últimos ${months.length} meses`;
  return {
    summary: `${period} · ${moneyLabel(totalCents)}`,
    description:
      `${subscription.name}: ` +
      all
        .map(({ month, cents }) => `${shortMonthName(month)} ${plainAmountLabel(cents)}`)
        .join(", ") +
      (hasForecast ? " (o último é previsto)" : ""),
    forecastNote: hasForecast ? `*${monthName(nextMonth)} previsto` : null,
    bars: all.map(({ month, cents }, index) => {
      const isForecast = index >= past.length;
      return {
        label: `${shortMonthName(month)}${isForecast ? "*" : ""}`,
        amount: { cents, formatted: plainAmountLabel(cents) },
        isForecast,
      };
    }),
    recentCharges: charges.slice(0, RECENT_CHARGES).map(({ occurredOn, amountCents }) => ({
      dateLabel: dayLabel(occurredOn),
      amount: moneyValue(amountCents),
    })),
  };
}

function toTip({ data, monthlyTotalCents }: SubscriptionListResponse): string {
  const total = subscriptionsTotalLabel(
    data.length,
    monthlyTotalCents,
    "Esta é sua única assinatura:",
  );
  return `${total} por mês. Quer ver quanto sobraria cortando${data.length === 1 ? "" : " uma delas"}?`;
}
