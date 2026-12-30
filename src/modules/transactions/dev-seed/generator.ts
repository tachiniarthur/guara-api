import { createRandom } from "@/database/seeders/data/random";
import { addDaysToDayKey, addMonthsToDayKey } from "@/shared/dates";
import type { TransactionDirection, TransactionKind } from "@/shared/spending";

/**
 * Gerador do seed de desenvolvimento (contrato C1): função pura, com semente fixa, que devolve
 * sempre o mesmo conjunto para a mesma data. Uns 6 meses de lançamentos de uma conta corrente
 * e um cartão de crédito: salário, contas fixas, pagamento da fatura, assinaturas (algumas com
 * aumento de preço), gastos variáveis, um estorno e, nas últimas 2 semanas, três compras fora do
 * padrão (valor, madrugada e categoria nova). Usado pelos e2e; o `pnpm db:seed` tem o conjunto
 * próprio dele (`src/database/seeders/data/banking`).
 */

export type DevSeedAccountKey = "checking" | "card";

export interface DevSeedTransaction {
  providerTransactionId: string;
  account: DevSeedAccountKey;
  /** Dia em São Paulo. */
  occurredOn: string;
  occurredAt: Date | null;
  amountCents: number;
  direction: TransactionDirection;
  kind: TransactionKind;
  description: string;
  merchantName: string | null;
  providerCategory: string | null;
}

export interface DevSeedData {
  transactions: DevSeedTransaction[];
  /** Saldo da conta corrente e fatura aberta do cartão, depois de todos os lançamentos. */
  balances: Record<DevSeedAccountKey, number>;
  /** Primeiro dia das "últimas 2 semanas" (o segundo job, `firstSync: false`). */
  recentFrom: string;
}

/** Semente fixa: mesmo conjunto para a mesma data. */
const SEED = 20_261_023;
const OPENING_BALANCE_CENTS = 500_000;

/** [hora, minuto] em São Paulo. */
type Clock = [number, number];

type NewTransaction = Omit<
  DevSeedTransaction,
  "providerTransactionId" | "occurredAt" | "merchantName" | "providerCategory"
> &
  Partial<Pick<DevSeedTransaction, "merchantName" | "providerCategory">> & { at?: Clock };

/** Um dia do período e o que já foi lançado até ele. */
interface DayContext {
  day: string;
  dayOfMonth: number;
  /** 0 = domingo. */
  weekday: number;
  /** Meses desde o começo do período. */
  monthIndex: number;
  start: string;
  today: string;
  entries: readonly DevSeedTransaction[];
  add: (entry: Omit<NewTransaction, "occurredOn">) => void;
  purchase: (entry: Omit<NewTransaction, "occurredOn" | "direction" | "kind">) => void;
  between: (min: number, max: number) => number;
  hasChance: (probability: number) => boolean;
}

/** Horário de São Paulo (UTC−3, sem horário de verão desde 2019). */
const atSaoPaulo = (day: string, [hour, minute]: Clock) =>
  new Date(`${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00-03:00`);

const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

function monthsBetween(from: string, to: string): number {
  const [fromYear, fromMonth] = from.split("-").map(Number);
  const [toYear, toMonth] = to.split("-").map(Number);
  return (toYear! - fromYear!) * 12 + (toMonth! - fromMonth!);
}

const signedCents = (entry: DevSeedTransaction) =>
  entry.direction === "credit" ? entry.amountCents : -entry.amountCents;

/** Fatura do cartão no mês (YYYY-MM): compras menos estornos. */
const cardBillCents = (entries: readonly DevSeedTransaction[], month: string) =>
  entries
    .filter(
      (entry) =>
        entry.account === "card" &&
        entry.kind !== "card_bill_payment" &&
        entry.occurredOn.startsWith(month),
    )
    .reduce((sum, entry) => sum - signedCents(entry), 0);

export function generateDevSeed(today: string): DevSeedData {
  const random = createRandom(SEED);
  const start = addMonthsToDayKey(today, -6);
  const entries: DevSeedTransaction[] = [];

  for (let day = start; day <= today; day = addDaysToDayKey(day, 1)) {
    const add: DayContext["add"] = ({ at, ...entry }) => {
      entries.push({
        merchantName: null,
        providerCategory: null,
        ...entry,
        occurredOn: day,
        providerTransactionId: `dev-${day}-${String(entries.length + 1).padStart(4, "0")}`,
        occurredAt: at ? atSaoPaulo(day, at) : null,
      });
    };
    const ctx: DayContext = {
      day,
      dayOfMonth: Number(day.slice(8, 10)),
      weekday: weekdayOf(day),
      monthIndex: monthsBetween(start, day),
      start,
      today,
      entries,
      add,
      purchase: (entry) => add({ ...entry, direction: "debit", kind: "purchase" }),
      between: (min, max) => Math.round(min + random.next() * (max - min)),
      hasChance: (probability) => random.next() < probability,
    };
    addCheckingEntries(ctx);
    addSubscriptions(ctx);
    addVariableSpending(ctx);
    addUnusualPurchases(ctx);
  }

  return {
    transactions: entries,
    balances: {
      checking: entries
        .filter((entry) => entry.account === "checking")
        .reduce((sum, entry) => sum + signedCents(entry), OPENING_BALANCE_CENTS),
      card: Math.max(cardBillCents(entries, today.slice(0, 7)), 0),
    },
    recentFrom: addDaysToDayKey(today, -13),
  };
}

/** Conta corrente: salário, poupança, fatura do cartão, contas fixas e tarifa. */
function addCheckingEntries(ctx: DayContext): void {
  switch (ctx.dayOfMonth) {
    case 5:
      return ctx.add({
        account: "checking",
        amountCents: 650_000,
        direction: "credit",
        kind: "income",
        description: "PAGTO SALARIO EMPRESA DEV LTDA",
        merchantName: "Empresa Dev",
        providerCategory: "Salary",
      });
    case 6:
      return ctx.add({
        account: "checking",
        amountCents: 50_000,
        direction: "debit",
        kind: "transfer_own",
        description: "TRANSFERENCIA PARA POUPANCA",
        providerCategory: "Transfers",
        at: [9, 15],
      });
    case 8:
      return payCardBill(ctx);
    case 10:
      return ctx.purchase({
        account: "checking",
        description: "ALUGUEL IMOBILIARIA CENTRO",
        merchantName: "Imobiliária Centro",
        amountCents: 180_000,
        providerCategory: "Housing",
        at: [8, 30],
      });
    case 12:
      return ctx.purchase({
        account: "checking",
        description: "ENEL SP CONTA DE LUZ",
        merchantName: "Enel",
        amountCents: ctx.between(15_000, 22_000),
        providerCategory: "Utilities",
        at: [7, 45],
      });
    case 15:
      return ctx.purchase({
        account: "checking",
        description: "VIVO FIBRA INTERNET",
        merchantName: "Vivo",
        amountCents: 11_990,
        at: [7, 50],
      });
    case 25:
      return ctx.add({
        account: "checking",
        amountCents: 3_290,
        direction: "debit",
        kind: "fee",
        description: "TARIFA PACOTE SERVICOS",
        providerCategory: "Bank fees",
      });
  }
}

/** Paga a fatura do mês anterior: sai da conta e entra no cartão. */
function payCardBill({ day, entries, add }: DayContext): void {
  const amountCents = cardBillCents(entries, addMonthsToDayKey(day, -1).slice(0, 7));
  if (amountCents <= 0) return;
  const at: Clock = [10, 0];
  const kind = "card_bill_payment";
  add({
    account: "checking",
    amountCents,
    direction: "debit",
    kind,
    description: "PAGAMENTO FATURA CARTAO",
    at,
  });
  add({
    account: "card",
    amountCents,
    direction: "credit",
    kind,
    description: "PAGAMENTO RECEBIDO",
    at,
  });
}

/** Assinaturas no cartão: academia e streaming sobem de preço no período, e uma é anual. */
function addSubscriptions({ day, dayOfMonth, monthIndex, start, purchase }: DayContext): void {
  if (dayOfMonth === 1) {
    purchase({
      account: "card",
      description: "SMART FIT MENSALIDADE",
      merchantName: "Smart Fit",
      amountCents: monthIndex >= 3 ? 11_990 : 9_990,
      at: [6, 5],
    });
  }
  if (dayOfMonth === 3) {
    purchase({
      account: "card",
      description: "NETFLIX.COM",
      merchantName: "Netflix",
      amountCents: monthIndex >= 4 ? 4_490 : 3_990,
      providerCategory: "Digital services",
      at: [10, 10],
    });
  }
  if (dayOfMonth === 7) {
    purchase({
      account: "card",
      description: "SPOTIFY",
      merchantName: "Spotify",
      amountCents: 2_190,
      providerCategory: "Digital services",
      at: [9, 30],
    });
  }
  if (day === addDaysToDayKey(start, 19)) {
    purchase({
      account: "card",
      description: "AMAZON PRIME ANUAL",
      merchantName: "Amazon Prime",
      amountCents: 16_680,
      providerCategory: "Digital services",
      at: [12, 0],
    });
  }
}

/** Mercado, padaria, delivery, corridas, combustível, farmácia e um estorno. */
function addVariableSpending(ctx: DayContext): void {
  const { dayOfMonth, weekday, monthIndex, purchase, between, hasChance } = ctx;
  if (weekday === 6) {
    purchase({
      account: "card",
      description: "SUPERMERCADO PAO DE ACUCAR",
      merchantName: "Pão de Açúcar",
      amountCents: between(25_000, 45_000),
      providerCategory: "Groceries",
      at: [between(9, 12), between(0, 59)],
    });
  }
  if (weekday === 0) {
    purchase({
      account: "card",
      description: "PADARIA PAO QUENTE",
      merchantName: "Padaria Pão Quente",
      amountCents: between(1_500, 3_500),
      at: [between(8, 10), between(0, 59)],
    });
  }
  if (weekday === 5 || hasChance(0.12)) {
    purchase({
      account: "card",
      description: "IFOOD *RESTAURANTE SABOR",
      merchantName: "iFood",
      amountCents: between(4_000, 9_000),
      at: [between(19, 22), between(0, 59)],
    });
  }
  if (weekday >= 1 && weekday <= 5 && hasChance(0.3)) {
    purchase({
      account: "card",
      description: "UBER *TRIP",
      merchantName: "Uber",
      amountCents: between(1_500, 4_000),
      providerCategory: "Taxi and ride hailing",
      at: [hasChance(0.5) ? 8 : 18, between(0, 59)],
    });
  }
  if (dayOfMonth === 2 || dayOfMonth === 17) {
    purchase({
      account: "card",
      description: "POSTO SHELL",
      merchantName: "Shell",
      amountCents: between(20_000, 28_000),
      providerCategory: "Gas stations",
      at: [between(7, 20), between(0, 59)],
    });
  }
  if (dayOfMonth === 20) {
    purchase({
      account: "card",
      description: "DROGASIL",
      merchantName: "Drogasil",
      amountCents: between(3_000, 12_000),
      at: [between(10, 20), between(0, 59)],
    });
  }
  if (monthIndex === 2 && dayOfMonth === 14) {
    ctx.add({
      account: "card",
      amountCents: 5_500,
      direction: "credit",
      kind: "refund",
      description: "ESTORNO IFOOD *RESTAURANTE SABOR",
      merchantName: "iFood",
      at: [15, 20],
    });
  }
}

/** Últimas 2 semanas: compras fora do padrão (categoria nova, valor e madrugada). */
function addUnusualPurchases({ day, today, purchase }: DayContext): void {
  if (day === addDaysToDayKey(today, -8)) {
    purchase({
      account: "card",
      description: "PETZ PET SHOP",
      merchantName: "Petz",
      amountCents: 45_000,
      at: [14, 30],
    });
  }
  if (day === addDaysToDayKey(today, -5)) {
    purchase({
      account: "card",
      description: "SUPERMERCADO PAO DE ACUCAR",
      merchantName: "Pão de Açúcar",
      amountCents: 180_000,
      providerCategory: "Groceries",
      at: [11, 0],
    });
  }
  if (day === addDaysToDayKey(today, -3)) {
    purchase({
      account: "card",
      description: "IFOOD *RESTAURANTE SABOR",
      merchantName: "iFood",
      amountCents: 8_900,
      at: [3, 12],
    });
  }
}
