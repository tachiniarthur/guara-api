import type { BankingProfile } from "../profiles";
import {
  BAKERIES,
  CARE,
  FUEL,
  GROCERIES,
  HOME,
  LEISURE,
  PETS,
  PHARMACIES,
  RESTAURANTS,
  SHOPS,
  TRIPS,
} from "./banking.catalog";
import { dayIn, merchantNameFrom } from "./banking-ledger";
import type { BankingContext } from "./household";

interface Habit {
  /** Quantas vezes por mês, ou a chance de acontecer uma vez. */
  frequency: { times: [number, number] } | { chance: number };
  /** Faixa de valor em reais. */
  reais: [number, number];
  /** Um lugar só, ou vários para sortear. */
  places: string | readonly string[];
  category: string;
  hours: [number, number];
}

/** Reajuste da assinatura que sobe de preço. */
const SUBSCRIPTION_RAISE = 1.18;

const CAR_HABITS: Habit[] = [
  {
    frequency: { times: [2, 4] },
    reais: [150, 390],
    places: FUEL,
    category: "transporte",
    hours: [7, 20],
  },
  {
    frequency: { times: [1, 4] },
    reais: [12, 48],
    places: "ESTACIONAMENTO SHOPPING",
    category: "transporte",
    hours: [10, 22],
  },
];

/** Quem não tem carro usa mais corridas de aplicativo. */
const RIDE_HABITS: Habit[] = [
  {
    frequency: { times: [6, 14] },
    reais: [14, 72],
    places: "99 *CORRIDA",
    category: "transporte",
    hours: [10, 22],
  },
];

/** As compras do dia a dia no cartão, na ordem do sorteio. */
function habitsOf(profile: BankingProfile): Habit[] {
  return [
    {
      frequency: { times: [3, 6] },
      reais: [90, 780],
      places: GROCERIES,
      category: "supermercado",
      hours: [8, 21],
    },
    {
      frequency: { times: [6, 16] },
      reais: [28, 190],
      places: RESTAURANTS,
      category: "restaurantes",
      hours: [11, 23],
    },
    {
      frequency: { times: [5, 12] },
      reais: [7, 48],
      places: BAKERIES,
      category: "alimentacao",
      hours: [6, 10],
    },
    {
      frequency: { times: [4, 14] },
      reais: [14, 72],
      places: "UBER *TRIP",
      category: "transporte",
      hours: [7, 23],
    },
    ...(profile.car ? CAR_HABITS : RIDE_HABITS),
    {
      frequency: { times: [1, 4] },
      reais: [22, 240],
      places: PHARMACIES,
      category: "saude",
      hours: [9, 21],
    },
    {
      frequency: { chance: 0.35 },
      reais: [180, 480],
      places: "CLINICA SORRISO ODONTO",
      category: "saude",
      hours: [9, 18],
    },
    {
      frequency: { times: [1, 5] },
      reais: [39, 520],
      places: SHOPS,
      category: "compras",
      hours: [9, 23],
    },
    {
      frequency: { chance: 0.4 },
      reais: [80, 1_200],
      places: HOME,
      category: "casa",
      hours: [9, 20],
    },
    {
      frequency: { times: [1, 4] },
      reais: [28, 260],
      places: LEISURE,
      category: "lazer",
      hours: [18, 23],
    },
    {
      frequency: { chance: profile.pets },
      reais: [60, 280],
      places: PETS,
      category: "pets",
      hours: [9, 19],
    },
    {
      frequency: { chance: 0.8 },
      reais: [45, 190],
      places: CARE,
      category: "cuidados pessoais",
      hours: [9, 20],
    },
    {
      frequency: { chance: 0.3 },
      reais: [49, 240],
      places: "LIVRARIA LER MAIS",
      category: "educacao",
      hours: [10, 21],
    },
  ];
}

/** O que vai para o cartão no mês: dia a dia, assinaturas e viagens. */
export function addMonthlyCardSpending(ctx: BankingContext, month: string): void {
  for (const habit of habitsOf(ctx.profile)) addHabit(ctx, month, habit);
  addSubscriptions(ctx, month);
  if (ctx.household.tripMonths.includes(month)) addTrip(ctx, month);
}

function addHabit({ ledger, random }: BankingContext, month: string, habit: Habit): void {
  const { frequency, reais, places, category, hours } = habit;
  const purchases =
    "times" in frequency
      ? ledger.countBetween(frequency.times[0], frequency.times[1])
      : Number(ledger.isLikely(frequency.chance));
  for (let i = 0; i < purchases; i += 1) {
    ledger.purchase({
      account: ledger.card(),
      occurredOn: dayIn(month, random.int(1, 28)),
      amountCents: ledger.amountBetween(reais[0], reais[1]),
      description: typeof places === "string" ? places : random.pick(places),
      providerCategory: category,
      hours,
    });
  }
}

function addSubscriptions({ ledger, random, household }: BankingContext, month: string): void {
  for (const subscription of household.subscriptions) {
    const isRaised = subscription === household.raisedSubscription && month >= household.raisedFrom;
    ledger.payment({
      account: subscription.account,
      occurredOn: dayIn(month, subscription.day),
      amountCents: isRaised
        ? Math.round(subscription.cents * SUBSCRIPTION_RAISE)
        : subscription.cents,
      description: subscription.name,
      providerCategory: subscription.category,
      merchantName: merchantNameFrom(subscription.name),
      time: [3, random.int(0, 59)],
    });
  }
}

/** Passagem, hospedagem e quatro refeições fora. */
function addTrip({ ledger, random }: BankingContext, month: string): void {
  const trip = random.pick(TRIPS);
  const day = random.int(3, 20);
  ledger.purchase({
    account: "a-card",
    occurredOn: dayIn(month, day),
    amountCents: random.reais(900, 2_600),
    description: trip.airline,
    providerCategory: "viagem",
    hours: [10, 22],
  });
  ledger.purchase({
    account: "a-card",
    occurredOn: dayIn(month, day + 1),
    amountCents: random.reais(600, 2_400),
    description: trip.stay,
    providerCategory: "viagem",
    hours: [10, 22],
  });
  for (let meal = 0; meal < 4; meal += 1) {
    ledger.purchase({
      account: "a-card",
      occurredOn: dayIn(month, day + 5 + meal),
      amountCents: random.reais(45, 260),
      description: random.pick(RESTAURANTS),
      providerCategory: "restaurantes",
      hours: [12, 22],
    });
  }
}
