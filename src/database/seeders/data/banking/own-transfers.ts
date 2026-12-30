import { dayIn } from "./banking-ledger";
import type { BankingContext } from "./household";

/** O que anda entre as contas da própria pessoa no mês: poupança, aplicações e o outro banco. */
export function addOwnTransfers(
  { ledger, random, profile, bankNames }: BankingContext,
  month: string,
): void {
  if (profile.saving && profile.savings) {
    ledger.transfer({
      from: "a-checking",
      to: "a-savings",
      occurredOn: dayIn(month, 6),
      amountCents: random.reais(profile.saving[0], profile.saving[1]),
      sentDescription: "TRANSF PARA POUPANCA",
      receivedDescription: "TRANSF DA CONTA CORRENTE",
      time: [9, 0],
    });
  }
  if (profile.investing && random.chance(0.6)) {
    ledger.add(
      {
        account: "a-checking",
        occurredOn: dayIn(month, 7),
        amountCents: random.reais(profile.investing[0], profile.investing[1]),
        description: "APLICACAO INVESTIMENTOS",
        providerCategory: "investimentos",
        time: [10, 30],
      },
      { direction: "debit", kind: "transfer_own" },
    );
  }
  if (profile.banks === 2 && random.chance(0.5)) {
    ledger.transfer({
      from: "b-checking",
      to: "a-checking",
      occurredOn: dayIn(month, 21),
      amountCents: random.reais(400, 2_000),
      sentDescription: `TRANSF PARA ${bankNames.main.toUpperCase()}`,
      receivedDescription: `TRANSF DE ${bankNames.other.toUpperCase()}`,
      time: [14, 0],
    });
  }
}
