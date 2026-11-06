import { addDaysToDayKey, addMonthsToDayKey } from "@/shared/dates";
import type { TransactionDirection, TransactionKind } from "@/shared/spending";

/**
 * Gerador do seed de desenvolvimento (contrato C1): função pura, com semente fixa, que devolve
 * sempre o mesmo conjunto para a mesma data. Uns 6 meses de lançamentos de uma conta corrente
 * e um cartão de crédito: salário, contas fixas, pagamento da fatura, assinaturas (algumas com
 * aumento de preço), gastos variáveis, um estorno e, nas últimas 2 semanas, três compras fora do
 * padrão (valor, madrugada e categoria nova). Usado pelo `BankingSeeder` (`pnpm db:seed`) e pelos e2e.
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

/** mulberry32: PRNG pequeno e determinístico. */
function prng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Horário de São Paulo (UTC−3, sem horário de verão desde 2019). */
const atSaoPaulo = (day: string, hour: number, minute: number) =>
  new Date(`${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00-03:00`);

const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

export function generateDevSeed(today: string): DevSeedData {
  const random = prng(SEED);
  const between = (min: number, max: number) => Math.round(min + random() * (max - min));
  const chance = (probability: number) => random() < probability;

  const start = addMonthsToDayKey(today, -6);
  const recentFrom = addDaysToDayKey(today, -13);
  const firstMonth = start.slice(0, 7);
  const out: DevSeedTransaction[] = [];
  let seq = 0;

  const add = (
    tx: Omit<DevSeedTransaction, "providerTransactionId" | "occurredAt"> & {
      at?: [number, number] | null;
    },
  ) => {
    const { at, ...rest } = tx;
    out.push({
      ...rest,
      providerTransactionId: `dev-${tx.occurredOn}-${String(++seq).padStart(4, "0")}`,
      occurredAt: at ? atSaoPaulo(tx.occurredOn, at[0], at[1]) : null,
    });
  };
  const purchase = (
    day: string,
    account: DevSeedAccountKey,
    description: string,
    merchantName: string,
    amountCents: number,
    providerCategory: string | null,
    at: [number, number] | null,
  ) =>
    add({
      account,
      occurredOn: day,
      amountCents,
      direction: "debit",
      kind: "purchase",
      description,
      merchantName,
      providerCategory,
      at,
    });

  /** Compras do cartão por mês (YYYY-MM), para o pagamento da fatura do mês seguinte. */
  const cardByMonth = new Map<string, number>();
  const monthIndex = (day: string) => {
    const [y0, m0] = firstMonth.split("-").map(Number);
    const [y1, m1] = day.slice(0, 7).split("-").map(Number);
    return (y1! - y0!) * 12 + (m1! - m0!);
  };

  for (let day = start; day <= today; day = addDaysToDayKey(day, 1)) {
    const dom = Number(day.slice(8, 10));
    const month = day.slice(0, 7);
    const index = monthIndex(day);
    const recent = day >= recentFrom;

    // Conta corrente: salário, contas fixas, poupança, tarifa e a fatura do cartão.
    if (dom === 5) {
      add({
        account: "checking",
        occurredOn: day,
        amountCents: 650_000,
        direction: "credit",
        kind: "income",
        description: "PAGTO SALARIO EMPRESA DEV LTDA",
        merchantName: "Empresa Dev",
        providerCategory: "Salary",
        at: null,
      });
    }
    if (dom === 6) {
      add({
        account: "checking",
        occurredOn: day,
        amountCents: 50_000,
        direction: "debit",
        kind: "transfer_own",
        description: "TRANSFERENCIA PARA POUPANCA",
        merchantName: null,
        providerCategory: "Transfers",
        at: [9, 15],
      });
    }
    if (dom === 8) {
      const previous = addMonthsToDayKey(`${month}-01`, -1).slice(0, 7);
      const bill = cardByMonth.get(previous) ?? 0;
      if (bill > 0) {
        const common = {
          occurredOn: day,
          amountCents: bill,
          kind: "card_bill_payment" as const,
          merchantName: null,
          providerCategory: null,
          at: [10, 0] as [number, number],
        };
        add({
          ...common,
          account: "checking",
          direction: "debit",
          description: "PAGAMENTO FATURA CARTAO",
        });
        add({ ...common, account: "card", direction: "credit", description: "PAGAMENTO RECEBIDO" });
      }
    }
    if (dom === 10) {
      purchase(
        day,
        "checking",
        "ALUGUEL IMOBILIARIA CENTRO",
        "Imobiliária Centro",
        180_000,
        "Housing",
        [8, 30],
      );
    }
    if (dom === 12) {
      purchase(
        day,
        "checking",
        "ENEL SP CONTA DE LUZ",
        "Enel",
        between(15_000, 22_000),
        "Utilities",
        [7, 45],
      );
    }
    if (dom === 15) {
      purchase(day, "checking", "VIVO FIBRA INTERNET", "Vivo", 11_990, null, [7, 50]);
    }
    if (dom === 25) {
      add({
        account: "checking",
        occurredOn: day,
        amountCents: 3_290,
        direction: "debit",
        kind: "fee",
        description: "TARIFA PACOTE SERVICOS",
        merchantName: null,
        providerCategory: "Bank fees",
        at: null,
      });
    }

    // Cartão: assinaturas (Netflix e academia sobem de preço no meio do período) e uma anual.
    const cardStart = out.length;
    if (dom === 1) {
      purchase(
        day,
        "card",
        "SMART FIT MENSALIDADE",
        "Smart Fit",
        index >= 3 ? 11_990 : 9_990,
        null,
        [6, 5],
      );
    }
    if (dom === 3) {
      purchase(
        day,
        "card",
        "NETFLIX.COM",
        "Netflix",
        index >= 4 ? 4_490 : 3_990,
        "Digital services",
        [10, 10],
      );
    }
    if (dom === 7) {
      purchase(day, "card", "SPOTIFY", "Spotify", 2_190, "Digital services", [9, 30]);
    }
    if (day === addDaysToDayKey(start, 19)) {
      purchase(
        day,
        "card",
        "AMAZON PRIME ANUAL",
        "Amazon Prime",
        16_680,
        "Digital services",
        [12, 0],
      );
    }

    // Cartão: gastos variáveis.
    if (weekday(day) === 6) {
      purchase(
        day,
        "card",
        "SUPERMERCADO PAO DE ACUCAR",
        "Pão de Açúcar",
        between(25_000, 45_000),
        "Groceries",
        [between(9, 12), between(0, 59)],
      );
    }
    if (weekday(day) === 0) {
      purchase(
        day,
        "card",
        "PADARIA PAO QUENTE",
        "Padaria Pão Quente",
        between(1_500, 3_500),
        null,
        [between(8, 10), between(0, 59)],
      );
    }
    if (weekday(day) === 5 || chance(0.12)) {
      purchase(day, "card", "IFOOD *RESTAURANTE SABOR", "iFood", between(4_000, 9_000), null, [
        between(19, 22),
        between(0, 59),
      ]);
    }
    if (weekday(day) >= 1 && weekday(day) <= 5 && chance(0.3)) {
      purchase(day, "card", "UBER *TRIP", "Uber", between(1_500, 4_000), "Taxi and ride hailing", [
        chance(0.5) ? 8 : 18,
        between(0, 59),
      ]);
    }
    if (dom === 2 || dom === 17) {
      purchase(day, "card", "POSTO SHELL", "Shell", between(20_000, 28_000), "Gas stations", [
        between(7, 20),
        between(0, 59),
      ]);
    }
    if (dom === 20) {
      purchase(day, "card", "DROGASIL", "Drogasil", between(3_000, 12_000), null, [
        between(10, 20),
        between(0, 59),
      ]);
    }
    if (index === 2 && dom === 14) {
      add({
        account: "card",
        occurredOn: day,
        amountCents: 5_500,
        direction: "credit",
        kind: "refund",
        description: "ESTORNO IFOOD *RESTAURANTE SABOR",
        merchantName: "iFood",
        providerCategory: null,
        at: [15, 20],
      });
    }

    // Últimas 2 semanas: compras fora do padrão (valor, madrugada e categoria nova).
    if (recent && day === addDaysToDayKey(today, -8)) {
      purchase(day, "card", "PETZ PET SHOP", "Petz", 45_000, null, [14, 30]);
    }
    if (recent && day === addDaysToDayKey(today, -5)) {
      purchase(
        day,
        "card",
        "SUPERMERCADO PAO DE ACUCAR",
        "Pão de Açúcar",
        180_000,
        "Groceries",
        [11, 0],
      );
    }
    if (recent && day === addDaysToDayKey(today, -3)) {
      purchase(day, "card", "IFOOD *RESTAURANTE SABOR", "iFood", 8_900, null, [3, 12]);
    }

    // Fatura: compras menos estornos do cartão no mês.
    for (const tx of out.slice(cardStart)) {
      if (tx.account !== "card" || tx.kind === "card_bill_payment") continue;
      const signed = tx.direction === "debit" ? tx.amountCents : -tx.amountCents;
      cardByMonth.set(month, (cardByMonth.get(month) ?? 0) + signed);
    }
  }

  let checking = OPENING_BALANCE_CENTS;
  for (const tx of out) {
    if (tx.account === "checking")
      checking += tx.direction === "credit" ? tx.amountCents : -tx.amountCents;
  }
  return {
    transactions: out,
    balances: { checking, card: Math.max(cardByMonth.get(today.slice(0, 7)) ?? 0, 0) },
    recentFrom,
  };
}
