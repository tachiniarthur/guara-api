import { addMonthsToDayKey, lastDayOfMonth } from "@/shared/dates";
import {
  capitalize,
  countLabel,
  dayLabel,
  moneyLabel,
  moneyValue,
  monthName,
} from "@/shared/format";
import type { Subscription, SubscriptionCalendarMonth } from "@/shared/schemas";

/** Fim da primeira quinzena. */
const FIRST_HALF_LAST_DAY = 15;

/** Uma cobrança prevista (ou feita) num mês. */
export interface MonthCharge {
  subscription: Subscription;
  day: number;
}

/** Dia que marca a cobrança: o da próxima ou, sem previsão, o da última. */
export function chargeReferenceDay({ nextChargeOn, lastChargeOn }: Subscription): string | null {
  return nextChargeOn ?? lastChargeOn;
}

/** As cobranças do mês em ordem de dia: mensais em todo mês, anuais só no mês delas. */
export function chargesInMonth(
  subscriptions: readonly Subscription[],
  month: string,
): MonthCharge[] {
  const dayCount = dayCountOf(month);
  return subscriptions
    .flatMap((subscription) => {
      const reference = chargeReferenceDay(subscription);
      if (reference === null) return [];
      const isInMonth =
        subscription.period === "monthly" || reference.slice(5, 7) === month.slice(5, 7);
      if (!isInMonth) return [];
      const chargeDay = subscription.chargeDay ?? Number(reference.slice(8));
      return [{ subscription, day: Math.min(chargeDay, dayCount) }];
    })
    .sort((a, b) => a.day - b.day);
}

export function dayCountOf(month: string): number {
  return Number(lastDayOfMonth(month).slice(8));
}

/** Junta as cobranças do mesmo dia, na ordem dos dias. */
export function groupByDay(
  charges: readonly MonthCharge[],
): Array<{ day: number; charges: MonthCharge[] }> {
  const chargesByDay = new Map<number, MonthCharge[]>();
  for (const charge of charges) {
    chargesByDay.set(charge.day, [...(chargesByDay.get(charge.day) ?? []), charge]);
  }
  return [...chargesByDay].map(([day, dayCharges]) => ({ day, charges: dayCharges }));
}

/** "R$ 80,00 até o dia 15 (2 cobranças) e R$ 40,00 depois (1 cobrança)." */
export function toCalendarNote(charges: readonly MonthCharge[], month: string): string {
  if (charges.length === 0) return `Nenhuma cobrança prevista em ${monthName(month)}.`;
  const firstHalf = charges.filter(({ day }) => day <= FIRST_HALF_LAST_DAY);
  const secondHalf = charges.filter(({ day }) => day > FIRST_HALF_LAST_DAY);
  if (secondHalf.length === 0) {
    return "Todas vencem até o dia 15. Nenhuma na segunda quinzena.";
  }
  if (firstHalf.length === 0) return "Todas vencem na segunda quinzena, depois do dia 15.";
  return (
    `${totalLabel(firstHalf)} até o dia 15 (${chargeCountLabel(firstHalf)}) e ` +
    `${totalLabel(secondHalf)} depois (${chargeCountLabel(secondHalf)}).`
  );
}

/** Um mês do calendário de cobranças. `today` é o dia de hoje (YYYY-MM-DD). */
export function toCalendarMonth(
  subscriptions: readonly Subscription[],
  month: string,
  today: string,
): SubscriptionCalendarMonth {
  const charges = chargesInMonth(subscriptions, month);
  const firstDay = `${month}-01`;
  const name = monthName(month);
  return {
    month,
    name: capitalize(name),
    title: `${capitalize(name)} de ${month.slice(0, 4)}`,
    dayCount: dayCountOf(month),
    firstWeekday: Number(dayLabel(firstDay, "i")) % 7,
    summary: `${countLabel(charges.length, "assinatura", "assinaturas")} · ${totalLabel(charges)}`,
    note: toCalendarNote(charges, month),
    days: groupByDay(charges).map(({ day, charges: dayCharges }) => ({
      day,
      description:
        `${day} de ${name}: ` +
        dayCharges
          .map(
            ({ subscription }) => `${subscription.name}, ${moneyLabel(subscription.amountCents)}`,
          )
          .join("; "),
      charges: dayCharges.map(({ subscription }) => ({
        subscriptionId: subscription.id,
        name: subscription.name,
        position: subscriptions.indexOf(subscription),
        amount: moneyValue(subscription.amountCents),
        detail: `${dayLabel(dayInMonth(month, day), "dd/MM")} · ${chargeStatusLabel(
          subscription,
          dayInMonth(month, day),
          today,
        )}`,
      })),
    })),
  };
}

/** Os `count` meses seguidos a partir de `month`. */
export function monthsFrom(month: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    addMonthsToDayKey(`${month}-01`, index).slice(0, 7),
  );
}

function dayInMonth(month: string, day: number): string {
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** Só diz que já cobrou quando a cobrança do mês apareceu nos lançamentos. */
function chargeStatusLabel(subscription: Subscription, chargeOn: string, today: string): string {
  if (subscription.lastChargeOn?.startsWith(chargeOn.slice(0, 7))) return "já cobrada";
  if (chargeOn < today) return "cobrança prevista";
  return subscription.period === "yearly" ? "cobrança anual" : "próxima cobrança";
}

function totalLabel(charges: readonly MonthCharge[]): string {
  return moneyLabel(charges.reduce((sum, { subscription }) => sum + subscription.amountCents, 0));
}

function chargeCountLabel(charges: readonly MonthCharge[]): string {
  return countLabel(charges.length, "cobrança", "cobranças");
}
