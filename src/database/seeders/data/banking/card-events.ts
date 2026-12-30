import { addDaysToDayKey, addMonthsToDayKey } from "@/shared/dates";
import { RESTAURANTS } from "./banking.catalog";
import { dayIn, merchantNameFrom, splitCents } from "./banking-ledger";
import { type BankingContext, scaleToHistory } from "./household";

/** Compras parceladas no cartão: uma parcela por mês desde o mês da compra. */
export function addInstallmentPurchases({ ledger, random, household }: BankingContext): void {
  for (const purchase of household.bigPurchases) {
    const purchasedOn = dayIn(purchase.month, purchase.day);
    splitCents(purchase.totalCents, purchase.installments).forEach((amountCents, i) => {
      ledger.payment({
        account: "a-card",
        occurredOn: addMonthsToDayKey(purchasedOn, i),
        amountCents,
        description: purchase.name,
        providerCategory: purchase.category,
        merchantName: merchantNameFrom(purchase.name),
        time: [random.int(10, 21), random.int(0, 59)],
        installmentNumber: i + 1,
        installmentTotal: purchase.installments,
        purchaseTotalCents: purchase.totalCents,
        purchasedOn,
      });
    });
  }
}

/** Estornos de algumas compras do cartão. */
export function addRefunds({ ledger, random, months }: BankingContext): void {
  const refundable = ledger.entries.filter(
    (entry) =>
      entry.kind === "purchase" && entry.account.endsWith("card") && entry.amountCents > 5_000,
  );
  for (const original of random.sample(refundable, scaleToHistory(random.int(2, 4), months))) {
    ledger.add(
      {
        account: original.account,
        occurredOn: addDaysToDayKey(original.occurredOn, random.int(2, 9)),
        amountCents: original.amountCents,
        description: `ESTORNO ${original.description}`,
        providerCategory: original.providerCategory,
        merchantName: original.merchantName,
        hours: [9, 18],
      },
      { direction: "credit", kind: "refund" },
    );
  }
}

/** Últimos dias: compras fora do padrão (valor, madrugada, categoria nova). */
export function addUnusualPurchases({
  today,
  ledger,
  random,
  secondaryCard,
}: BankingContext): void {
  ledger.purchase({
    account: "a-card",
    occurredOn: addDaysToDayKey(today, -random.int(1, 6)),
    amountCents: random.reais(1_600, 2_900),
    description: "LOJA ONLINE ELETRO TOP",
    providerCategory: "eletronicos",
    hours: [2, 3],
  });
  ledger.purchase({
    account: secondaryCard,
    occurredOn: addDaysToDayKey(today, -random.int(1, 8)),
    amountCents: random.reais(70, 160),
    description: random.pick(RESTAURANTS),
    providerCategory: "restaurantes",
    hours: [3, 4],
  });
  ledger.purchase({
    account: "a-card",
    occurredOn: addDaysToDayKey(today, -random.int(2, 10)),
    amountCents: random.reais(380, 950),
    description: "JOALHERIA BRILHO ETERNO",
    providerCategory: "compras",
    hours: [15, 18],
  });
}

/** Duas compras de hoje que o banco ainda não confirmou. */
export function addPendingPurchases({
  today,
  ledger,
  random,
  secondaryCard,
}: BankingContext): void {
  const lunch = random.pick(RESTAURANTS);
  ledger.payment({
    account: "a-card",
    occurredOn: today,
    amountCents: random.reais(30, 160),
    description: lunch,
    providerCategory: "restaurantes",
    merchantName: merchantNameFrom(lunch),
    status: "pending",
    time: [12, 40],
  });
  ledger.payment({
    account: secondaryCard,
    occurredOn: today,
    amountCents: random.reais(14, 60),
    description: "UBER *TRIP",
    providerCategory: "transporte",
    merchantName: merchantNameFrom("UBER *TRIP"),
    status: "pending",
    time: [8, 20],
  });
}
