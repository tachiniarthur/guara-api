import { addDaysToDayKey, addMonthsToDayKey } from "@/shared/dates";
import { outflowCents } from "./banking-ledger";
import type { SeedAccount, SeedBank, SeedBanking } from "./banking.types";
import type { BankingContext } from "./household";

/** Dia do pagamento da fatura do mês anterior. */
export const CARD_BILL_DUE_DAY = 12;

type SeedBills = SeedBanking["bills"];

/** Quando vence a fatura de um mês (YYYY-MM): no mês seguinte. */
export const billDueOn = (month: string): string =>
  addMonthsToDayKey(`${month}-${CARD_BILL_DUE_DAY}`, 1);

/** Fecha e paga a fatura de cada mês inteiro: o que o cartão gastou menos os estornos. */
export function payCardBills(ctx: BankingContext): SeedBills {
  const bills: SeedBills = {};
  for (const bank of ctx.banks) {
    for (const card of bank.accounts.filter((account) => account.type === "credit_card")) {
      bills[card.key] = ctx.months.slice(0, -1).flatMap((month) => {
        const totalCents = outflowCents(spendingInMonth(ctx, card, month));
        if (totalCents <= 0) return [];
        payBill(ctx, { bank, card, month, totalCents });
        return [{ month, totalCents }];
      });
    }
  }
  return bills;
}

/** O que entra na fatura do mês (sem os pagamentos e sem o que ainda está pendente). */
const spendingInMonth = ({ ledger }: BankingContext, card: SeedAccount, month: string) =>
  ledger.entries.filter(
    (entry) =>
      entry.account === card.key &&
      entry.occurredOn.startsWith(month) &&
      entry.kind !== "card_bill_payment" &&
      entry.status === "posted",
  );

interface BillPayment {
  bank: SeedBank;
  card: SeedAccount;
  month: string;
  totalCents: number;
}

function payBill(
  { ledger, random, bankNames }: BankingContext,
  { bank, card, month, totalCents }: BillPayment,
): void {
  const occurredOn = billDueOn(month);
  const checking = `${bank.key}-checking`;
  if (bank.key !== "a") {
    // A conta do segundo banco não tem salário: a conta principal cobre a fatura (e as contas
    // fixas dela) na véspera.
    ledger.transfer({
      from: "a-checking",
      to: checking,
      occurredOn: addDaysToDayKey(occurredOn, -1),
      amountCents: totalCents + random.reais(120, 260),
      sentDescription: `TRANSF PARA ${bankNames.other.toUpperCase()}`,
      receivedDescription: `TRANSF DE ${bankNames.main.toUpperCase()}`,
      time: [8, 30],
    });
  }
  const common = {
    occurredOn,
    amountCents: totalCents,
    providerCategory: "transferencias",
    time: [9, 45] as [number, number],
  };
  ledger.add(
    {
      ...common,
      account: checking,
      description: `PAGAMENTO FATURA ${card.name.toUpperCase()}`,
    },
    { direction: "debit", kind: "card_bill_payment" },
  );
  ledger.add(
    { ...common, account: card.key, description: "PAGAMENTO RECEBIDO" },
    { direction: "credit", kind: "card_bill_payment" },
  );
}

/** Saldo de cada conta hoje; no cartão, a fatura aberta. */
export function balancesOf(ctx: BankingContext): Record<string, number> {
  const accounts = ctx.banks.flatMap((bank) => bank.accounts);
  return Object.fromEntries(
    accounts.map((account) => [
      account.key,
      account.type === "credit_card"
        ? outflowCents(spendingInMonth(ctx, account, ctx.today.slice(0, 7)))
        : checkingBalance(ctx, account),
    ]),
  );
}

/** A conta começa com o bastante para nunca ficar negativa. */
function checkingBalance(
  { ledger, random, profile }: BankingContext,
  account: SeedAccount,
): number {
  const flow = ledger.entries
    .filter((entry) => entry.account === account.key && entry.status === "posted")
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
  let running = 0;
  let lowest = 0;
  for (const entry of flow) {
    running -= outflowCents([entry]);
    lowest = Math.min(lowest, running);
  }
  const wealth = Math.min(Math.max(profile.incomeRange[1] / 16_000, 0.2), 2.5);
  const [min, max] = account.type === "savings" ? [6_000, 28_000] : [1_500, 9_000];
  return random.reais(min * wealth, max * wealth) - lowest + running;
}
