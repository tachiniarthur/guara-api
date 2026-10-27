import { dec, toPercentString } from "@/shared/finance";
import type { Account } from "@/shared/schemas";
import type { AccountBalance } from "./accounts.service";

/**
 * Limite disponível e parte usada do cartão. Sem limite ou sem fatura informada, `null`
 * (nunca um valor inventado). Fatura acima do limite dá disponível negativo.
 */
export function creditUsage(
  creditLimitCents: number | null,
  billCents: number | null,
): { availableCreditCents: number | null; creditUsedPct: string | null } {
  if (creditLimitCents === null || billCents === null) {
    return { availableCreditCents: null, creditUsedPct: null };
  }
  return {
    availableCreditCents: creditLimitCents - billCents,
    creditUsedPct:
      creditLimitCents > 0 ? toPercentString(dec(billCents).dividedBy(creditLimitCents)) : null,
  };
}

export function toAccount(balance: AccountBalance): Account {
  const card = balance.type === "credit_card";
  return {
    id: balance.id,
    type: balance.type,
    name: balance.name,
    institutionName: balance.institutionName,
    maskedNumber: balance.maskedNumber,
    balanceCents: balance.balanceCents,
    creditLimitCents: balance.creditLimitCents,
    ...(card
      ? creditUsage(balance.creditLimitCents, balance.balanceCents)
      : { availableCreditCents: null, creditUsedPct: null }),
    balanceUpdatedAt: balance.balanceUpdatedAt,
    connectionStatus: balance.connectionStatus as Account["connectionStatus"],
    lastSyncedAt: balance.lastSyncedAt,
  };
}
