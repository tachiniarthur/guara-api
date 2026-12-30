import { addDaysToDayKey } from "@/shared/dates";
import { type BankingProfile, DEFAULT_BANKING_PROFILE } from "../profiles";
import type { Random } from "../random";
import { generateBanks } from "./bank-accounts";
import { BankingLedger } from "./banking-ledger";
import type { SeedBanking } from "./banking.types";
import { balancesOf, payCardBills } from "./bills-and-balances";
import {
  addInstallmentPurchases,
  addPendingPurchases,
  addRefunds,
  addUnusualPurchases,
} from "./card-events";
import { addMonthlyCardSpending } from "./daily-spending";
import { type BankingContext, historyMonths, planHousehold } from "./household";
import { addMonthlyBills } from "./monthly-bills";
import { addMonthlyIncome } from "./monthly-income";
import { addOwnTransfers } from "./own-transfers";

/**
 * Bancos fictícios e o histórico de lançamentos sorteados: renda (com 13º e reajuste), contas da
 * casa, dia a dia, assinaturas (uma com aumento), viagens, compras parceladas, estornos,
 * transferências entre contas próprias, pagamentos de fatura e, nas últimas 2 semanas, compras
 * fora do padrão. A categoria do provedor (`providerCategory`) segue os nomes que a categorização
 * entende (`shared/categories/provider-map.ts`).
 *
 * A ordem das partes é a ordem do sorteio: mudar uma de lugar muda o conjunto que cada semente dá.
 */
export function generateBanking(
  today: string,
  random: Random,
  profile: BankingProfile = DEFAULT_BANKING_PROFILE,
): SeedBanking {
  const ctx = createContext(today, random, profile);
  addMonths(ctx);
  addInstallmentPurchases(ctx);
  addRefunds(ctx);
  if (profile.recentAnomalies) addUnusualPurchases(ctx);
  addPendingPurchases(ctx);
  const bills = payCardBills(ctx);
  const balances = balancesOf(ctx);
  return {
    banks: ctx.banks,
    transactions: ctx.ledger.entries.toSorted(
      (a, b) =>
        a.occurredOn.localeCompare(b.occurredOn) ||
        a.providerTransactionId.localeCompare(b.providerTransactionId),
    ),
    balances,
    bills,
    recentFrom: addDaysToDayKey(today, -13),
    consentDays: profile.consentDays,
  };
}

function createContext(today: string, random: Random, profile: BankingProfile): BankingContext {
  const { banks, bankNames } = generateBanks(random, profile);
  const ledger = new BankingLedger(today, random, profile);
  const months = historyMonths(today, profile.months);
  const secondaryBank = profile.banks === 2 ? "b" : "a";
  return {
    today,
    random,
    profile,
    ledger,
    banks,
    bankNames,
    secondaryChecking: `${secondaryBank}-checking`,
    secondaryCard: `${secondaryBank}-card`,
    months,
    household: planHousehold(random, profile, months, ledger),
  };
}

function addMonths(ctx: BankingContext): void {
  const { random, profile, months, household } = ctx;
  const raiseIndex = Math.floor(months.length / 2);
  let salaryCents = household.initialSalaryCents;
  months.forEach((month, index) => {
    if (profile.raise && index === raiseIndex)
      salaryCents = Math.round(salaryCents * (1 + random.int(4, 9) / 100));
    addMonthlyIncome(ctx, month, salaryCents);
    addMonthlyBills(ctx, month);
    addMonthlyCardSpending(ctx, month);
    addOwnTransfers(ctx, month);
  });
}
