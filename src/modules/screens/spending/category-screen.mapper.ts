import { categoryNames } from "@/shared/categories";
import { monthKeyInSaoPaulo } from "@/shared/dates";
import {
  EMPTY_LABEL,
  countLabel,
  moneyValue,
  monthLabels,
  signedPercentLabel,
  wholeMoneyLabel,
} from "@/shared/format";
import type {
  AccountListResponse,
  AnomalyListResponse,
  BudgetSummaryResponse,
  CategoryListResponse,
  CategoryScreenResponse,
  SpendingCategoryResponse,
  SpendingSummaryResponse,
} from "@/shared/schemas";
import { isCategoryBudget } from "../budgets/budget-progress";
import { toLabelSources, toTransactionDays } from "../transactions/transaction-days";

/** Id da página dos lançamentos sem categoria. */
const UNCATEGORIZED_ID = "uncategorized";
const FULL_PERCENT = 100;

const BUDGET_STATUS_LABEL = {
  ok: "tranquilo",
  attention: "atenção",
  exceeded: "passou do teto",
} as const;

export interface CategorySources {
  category: SpendingCategoryResponse;
  summary: SpendingSummaryResponse;
  budgets: BudgetSummaryResponse;
  accounts: AccountListResponse;
  categories: CategoryListResponse;
  pendingAnomalies: AnomalyListResponse;
}

type CategoryTotals = SpendingSummaryResponse["categories"][number];

export function toCategoryScreen(sources: CategorySources, now: Date): CategoryScreenResponse {
  const { category } = sources;
  const transactions = category.transactions.data;
  const totals = sources.summary.categories.find((item) => item.categoryId === category.categoryId);
  const month = monthLabels(category.month);
  const transactionCountLabel = toTransactionCount(totals?.count ?? transactions.length);
  const labelSources = toLabelSources(
    sources.accounts.data,
    categoryNames(sources.categories.data),
    sources.pendingAnomalies,
  );
  return {
    categoryId: category.categoryId ?? UNCATEGORIZED_ID,
    name: category.name,
    month,
    caption: `${category.name} em ${month.name} · ${transactionCountLabel}`,
    transactionCountLabel,
    total: moneyValue(category.spentCents),
    shareLabel:
      totals?.sharePct == null ? EMPTY_LABEL : `${Math.round(Number(totals.sharePct))}% das saídas`,
    change: toChange(totals),
    budget: toCategoryBudget(sources.budgets, category, now),
    subcategories: toSubcategories(totals, category),
    days: toTransactionDays(transactions, labelSources, now),
  };
}

function toChange(totals: CategoryTotals | undefined): CategoryScreenResponse["change"] {
  if (totals?.changePct == null) return null;
  const percent = Math.round(Number(totals.changePct));
  return {
    label: signedPercentLabel(percent),
    isIncrease: percent > 0,
    reference:
      totals.averageCents === null
        ? "sem histórico dos 3 meses anteriores"
        : `que a média dos 3 meses anteriores (${wholeMoneyLabel(totals.averageCents)})`,
  };
}

function toCategoryBudget(
  budgets: BudgetSummaryResponse,
  { categoryId, month }: SpendingCategoryResponse,
  now: Date,
): CategoryScreenResponse["budget"] {
  const item = budgets.items
    .filter(isCategoryBudget)
    .find(({ budget }) => budget.categoryId === categoryId);
  if (!item) return null;
  const { limitCents } = item.budget;
  const usedPct = Number(item.usedPct ?? 0);
  const status = item.status ? BUDGET_STATUS_LABEL[item.status] : EMPTY_LABEL;
  const sentAmounts = item.noticesSent.map((percent) =>
    wholeMoneyLabel((limitCents * percent) / FULL_PERCENT),
  );
  const noticeNote =
    sentAmounts.length > 0
      ? `Aviso de ${sentAmounts.join(" e ")} já enviado`
      : "Nenhum aviso enviado ainda";
  // Mês fechado não tem "ritmo atual".
  const isClosed = month < monthKeyInSaoPaulo(now);
  const paceNote =
    item.projectedCents === null || isClosed
      ? ""
      : ` · no ritmo atual, fecha perto de ${wholeMoneyLabel(item.projectedCents)}`;
  return {
    limitLabel: `Teto de ${wholeMoneyLabel(limitCents)}`,
    statusLabel: `${Math.round(usedPct)}% · ${status}`,
    usedPct: Math.min(usedPct, FULL_PERCENT),
    reachedMarks: item.noticesSent.filter((percent) => percent < FULL_PERCENT),
    note: noticeNote + paceNote,
  };
}

/** Onde foi o dinheiro da categoria, da subcategoria que mais gastou para a que menos. */
function toSubcategories(
  totals: CategoryTotals | undefined,
  { spentCents, transactions }: SpendingCategoryResponse,
): CategoryScreenResponse["subcategories"] {
  const countById = new Map<string, number>();
  for (const { categoryId } of transactions.data) {
    if (categoryId) countById.set(categoryId, (countById.get(categoryId) ?? 0) + 1);
  }
  const totalCents = spentCents ?? 0;
  return (totals?.subcategories ?? [])
    .filter((subcategory) => subcategory.spentCents > 0)
    .sort((a, b) => b.spentCents - a.spentCents)
    .map((subcategory) => ({
      name: subcategory.name,
      countLabel: toTransactionCount(countById.get(subcategory.categoryId) ?? 0),
      shareLabel:
        totalCents > 0
          ? `${Math.round((subcategory.spentCents / totalCents) * FULL_PERCENT)}%`
          : EMPTY_LABEL,
      spent: moneyValue(subcategory.spentCents),
    }));
}

function toTransactionCount(count: number): string {
  return countLabel(count, "lançamento", "lançamentos");
}
