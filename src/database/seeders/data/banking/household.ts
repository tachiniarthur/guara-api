import { addMonthsToDayKey } from "@/shared/dates";
import type { BankingProfile } from "../profiles";
import type { Random } from "../random";
import { BIG_PURCHASES, EMPLOYERS, PEOPLE, SUBSCRIPTIONS } from "./banking.catalog";
import type { BankingLedger } from "./banking-ledger";
import type { SeedBank } from "./banking.types";

export interface HouseholdSubscription {
  name: string;
  category: string;
  cents: number;
  day: number;
  account: string;
}

export interface BigPurchase {
  name: string;
  category: string;
  installments: number;
  totalCents: number;
  month: string;
  day: number;
}

/** O que não muda de um mês para o outro: quem paga, quanto custa morar, o que se assina. */
export interface Household {
  employer: string;
  initialSalaryCents: number;
  /** Aluguel ou parcela do financiamento. */
  rentCents: number;
  condoCents: number;
  healthCents: number;
  schoolCents: number;
  partnerName: string;
  partnerIncomeCents: number;
  subscriptions: HouseholdSubscription[];
  /** A assinatura que sobe de preço, e desde que mês. */
  raisedSubscription: HouseholdSubscription;
  raisedFrom: string;
  tripMonths: string[];
  bigPurchases: BigPurchase[];
  freelanceMonths: ReadonlySet<string>;
}

/** O que as partes do gerador compartilham. */
export interface BankingContext {
  today: string;
  random: Random;
  profile: BankingProfile;
  ledger: BankingLedger;
  banks: SeedBank[];
  /** Nomes dos bancos nas transferências (o segundo aparece mesmo no perfil com um só). */
  bankNames: { main: string; other: string };
  /** Conta e cartão do dia a dia: os do segundo banco, ou os do principal para quem só tem um. */
  secondaryChecking: string;
  secondaryCard: string;
  months: string[];
  household: Household;
}

/** Os meses do histórico (YYYY-MM), do mais antigo ao atual. */
export function historyMonths(today: string, count: number): string[] {
  const start = `${addMonthsToDayKey(today, -(count - 1)).slice(0, 7)}-01`;
  return Array.from({ length: count }, (_, i) => addMonthsToDayKey(start, i).slice(0, 7));
}

/** Uma quantidade pensada para 12 meses, na proporção do histórico (pelo menos 1). */
export const scaleToHistory = (value: number, months: readonly string[]): number =>
  Math.max(1, Math.round((value * months.length) / 12));

/** Sorteia, uma vez, o que vale para o histórico inteiro. */
export function planHousehold(
  random: Random,
  profile: BankingProfile,
  months: string[],
  ledger: BankingLedger,
): Household {
  const reaisWithin = (range: [number, number] | null) =>
    range ? random.reais(range[0], range[1]) : 0;
  const employer = random.pick(EMPLOYERS);
  const initialSalaryCents = reaisWithin(profile.incomeRange);
  const rentCents = reaisWithin(profile.rent);
  const condoCents = reaisWithin(profile.condo);
  const healthCents = reaisWithin(profile.health);
  const schoolCents = reaisWithin(profile.school);
  const partnerName = random.pick(PEOPLE);
  const partnerIncomeCents = reaisWithin(profile.partnerIncome);
  const subscriptions = random
    .sample(SUBSCRIPTIONS, random.int(profile.subscriptions[0], profile.subscriptions[1]))
    .map(({ name, category, price }) => ({
      name,
      category,
      cents: random.reais(price[0], price[1]),
      day: random.int(1, 27),
      account: ledger.card(),
    }));
  return {
    employer,
    initialSalaryCents,
    rentCents,
    condoCents,
    healthCents,
    schoolCents,
    partnerName,
    partnerIncomeCents,
    subscriptions,
    raisedSubscription: random.pick(subscriptions),
    raisedFrom: months[months.length - 3]!,
    tripMonths: random.sample(
      months.slice(1, -1),
      profile.trips === 0 ? 0 : scaleToHistory(profile.trips, months),
    ),
    bigPurchases: planBigPurchases(random, profile, months),
    freelanceMonths: new Set(
      random.sample(months, random.int(scaleToHistory(4, months), scaleToHistory(7, months))),
    ),
  };
}

/** A primeira compra parcelada cai no começo do histórico; as outras, da metade para o fim. */
function planBigPurchases(
  random: Random,
  profile: BankingProfile,
  months: string[],
): BigPurchase[] {
  const monthBetween = (from: number, to: number) =>
    months[Math.min(random.int(Math.floor(from), Math.floor(to)), months.length - 1)]!;
  return random.sample(BIG_PURCHASES, profile.bigPurchases).map((item, i) => ({
    name: item.name,
    category: item.category,
    installments: item.installments,
    totalCents: random.reais(item.price[0], item.price[1]),
    month:
      i === 0
        ? monthBetween(0, months.length / 4)
        : monthBetween((months.length * 5) / 12, (months.length * 8) / 12),
    day: random.int(3, 25),
  }));
}
