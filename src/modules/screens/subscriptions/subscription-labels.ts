import { UNCATEGORIZED_NAME, type CategoryNames } from "@/shared/categories";
import { EMPTY_LABEL, dayLabel, shortMonthName } from "@/shared/format";
import type { Account, Subscription } from "@/shared/schemas";
import { accountLabel } from "../transactions/transaction-days";

/** O que os textos de uma assinatura precisam além dela. */
export interface SubscriptionLabelSources {
  accounts: readonly Account[];
  categories: CategoryNames;
}

export const MONTHS_IN_YEAR = 12;

export function periodLabel(period: Subscription["period"]): string {
  return period === "yearly" ? "por ano" : "por mês";
}

/** Conta em que cobra ("Banco Dev crédito"); a cadastrada à mão não tem. */
export function subscriptionAccountLabel(
  { accountId, source }: Subscription,
  { accounts }: SubscriptionLabelSources,
): string {
  const account = accounts.find((item) => item.id === accountId);
  if (account) return accountLabel(account);
  return source === "manual" ? "Cadastrada por você" : EMPTY_LABEL;
}

/** "Streaming · Banco Dev crédito". */
export function subscriptionDetailLabel(
  subscription: Subscription,
  sources: SubscriptionLabelSources,
): string {
  const category = sources.categories.nameOf.get(subscription.categoryId ?? "");
  return `${category ?? UNCATEGORIZED_NAME} · ${subscriptionAccountLabel(subscription, sources)}`;
}

/** "08 nov". */
export function chargeDayLabel(day: string): string {
  return `${dayLabel(day, "dd")} ${shortMonthName(day)}`;
}

/** Quanto o preço novo pesa a mais em um ano. */
export function yearlyIncreaseCents({ period, amountCents, priceIncrease }: Subscription): number {
  const increaseCents = increaseCentsOf({ amountCents, priceIncrease });
  return period === "yearly" ? increaseCents : increaseCents * MONTHS_IN_YEAR;
}

export function increaseCentsOf({
  amountCents,
  priceIncrease,
}: Pick<Subscription, "amountCents" | "priceIncrease">): number {
  return priceIncrease === null ? 0 : amountCents - priceIncrease.previousAmountCents;
}
