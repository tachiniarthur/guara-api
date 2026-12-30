import { UNCATEGORIZED_NAME, categoryNames } from "@/shared/categories";
import { EMPTY_LABEL, dayLabel } from "@/shared/format";
import type {
  Account,
  AccountListResponse,
  AnomalyListResponse,
  BudgetListResponse,
  CategoryListResponse,
  Transaction,
  TransactionDetailScreenResponse,
} from "@/shared/schemas";
import { accountLabel, signedAmount, timeLabel, weekdayLabel } from "./transaction-days";

const ACCOUNT_KIND: Record<Account["type"], string> = {
  checking: "conta corrente",
  savings: "poupança",
  credit_card: "cartão de crédito",
};

export interface TransactionDetailSources {
  transaction: Transaction;
  accounts: AccountListResponse;
  categories: CategoryListResponse;
  pendingAnomalies: AnomalyListResponse;
  budgets: BudgetListResponse;
}

export function toTransactionDetailScreen({
  transaction,
  accounts,
  categories,
  pendingAnomalies,
  budgets,
}: TransactionDetailSources): TransactionDetailScreenResponse {
  const { nameOf, parentOf } = categoryNames(categories.data);
  const account = accounts.data.find((item) => item.id === transaction.accountId);
  const anomaly = pendingAnomalies.data.find((item) => item.transaction.id === transaction.id);
  const topCategoryId = toTopCategoryId(transaction.categoryId, parentOf);
  const categoryName = nameOf.get(topCategoryId ?? "") ?? UNCATEGORIZED_NAME;
  const hasBudget = budgets.data.some(
    // O teto total (sem categoria) vale para toda compra.
    ({ categoryId }) => categoryId === null || categoryId === topCategoryId,
  );
  const date = `${weekdayLabel(transaction.occurredOn)}, ${dayLabel(transaction.occurredOn)}`;
  const moment = joinParts([date, timeLabel(transaction)]);
  return {
    id: transaction.id,
    description: transaction.merchantName ?? transaction.description,
    direction: transaction.direction,
    isUnusual: anomaly !== undefined,
    amount: signedAmount(transaction),
    summary: joinParts([moment, accountLabel(account)]),
    details: [
      { label: "Data", value: moment },
      { label: "Conta ou cartão", value: toFullAccountLabel(account) },
      { label: "Descrição no banco", value: transaction.description },
      { label: "Origem", value: joinParts(["Open Finance", account?.institutionName ?? null]) },
    ],
    categoryId: topCategoryId,
    categoryOptions: categories.data.map(({ id, name }) => ({ id, name })),
    pendingAnomalyId: anomaly?.id ?? null,
    noBudgetNote:
      transaction.direction === "debit" && !hasBudget
        ? `Esta compra não entra em nenhum teto. Você não tem teto para ${categoryName}.`
        : null,
  };
}

/** A categoria de cima do lançamento; `null` sem categoria ou com uma que não existe mais. */
function toTopCategoryId(
  categoryId: string | null,
  parentOf: ReadonlyMap<string, string | null>,
): string | null {
  if (categoryId === null || !parentOf.has(categoryId)) return null;
  return parentOf.get(categoryId) ?? categoryId;
}

function toFullAccountLabel(account: Account | undefined): string {
  return account ? `${account.institutionName} · ${ACCOUNT_KIND[account.type]}` : EMPTY_LABEL;
}

function joinParts(parts: Array<string | null>): string {
  return parts.filter((part) => part !== null).join(" · ");
}
