import {
  EMPTY_LABEL,
  countLabel,
  leftoverLabel,
  moneyLabel,
  moneyValue,
  monthLabels,
  wholeMoneyValue,
} from "@/shared/format";
import type {
  AccountListResponse,
  AnomalyListResponse,
  SpendingSummaryResponse,
  TransactionsScreenResponse,
} from "@/shared/schemas";
import { toSpendingByCategory } from "../spending/spending-by-category";
import { timeLabel } from "./transaction-days";

export interface TransactionsScreenSources {
  hasTransactions: boolean;
  summary: SpendingSummaryResponse;
  accounts: AccountListResponse;
  pendingAnomalies: AnomalyListResponse;
}

export function toTransactionsScreen({
  hasTransactions,
  summary,
  accounts,
  pendingAnomalies,
}: TransactionsScreenSources): TransactionsScreenResponse {
  const month = monthLabels(summary.month);
  const banks = [...new Set(accounts.data.map((account) => account.institutionName))];
  const expenseCount = summary.categories.reduce((sum, category) => sum + category.count, 0);
  const { items, other } = toSpendingByCategory(summary);
  return {
    hasTransactions,
    month,
    caption: `${countLabel(expenseCount, "gasto", "gastos")} em ${month.name} · ${banks.join(" e ") || EMPTY_LABEL}`,
    banks,
    income: moneyValue(summary.incomeCents),
    spent: moneyValue(summary.spentCents),
    balanceLabel: `${leftoverLabel(summary.balanceCents)} até agora.`,
    topCategories: items,
    otherCategoriesSpent: wholeMoneyValue(other.spent.cents),
    unusualNotice: toUnusualNotice(pendingAnomalies, summary.month),
  };
}

/** Aviso da compra fora do padrão mais recente do mês da tela que ainda espera resposta. */
function toUnusualNotice({ data }: AnomalyListResponse, month: string): string | null {
  const anomaly = data.find(({ transaction }) => transaction.occurredOn.startsWith(month));
  if (!anomaly) return null;
  const { transaction } = anomaly;
  const time = timeLabel(transaction);
  return (
    `A compra de ${moneyLabel(transaction.amountCents)}${time ? ` às ${time}` : ""} está fora do seu padrão. ` +
    "Clique nela para confirmar se foi você."
  );
}
