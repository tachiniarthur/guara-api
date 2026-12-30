import { categoryNames } from "@/shared/categories";
import { addMonthsToDayKey, monthKeyInSaoPaulo } from "@/shared/dates";
import { capitalize, countLabel, monthLabels, monthName } from "@/shared/format";
import type {
  AccountListResponse,
  AnomalyListResponse,
  BudgetSummaryResponse,
  CategoryListResponse,
  SpendingDailyResponse,
  SpendingMonthlyResponse,
  SpendingScreenResponse,
  SpendingSummaryResponse,
  TransactionListResponse,
} from "@/shared/schemas";
import { isCategoryBudget, toBudgetProgress } from "../budgets/budget-progress";
import { toLabelSources, toLedgerEntry } from "../transactions/transaction-days";
import { toMonthForecast } from "./month-forecast";
import { toSpendingByCategory } from "./spending-by-category";
import { toMonthlyTotals, toSpendingPace, toWeekdayAverages } from "./spending-charts";

/** O que os outros módulos devolvem e Gastos mostra. */
export interface SpendingSources {
  daily: SpendingDailyResponse;
  /** Os meses anteriores que o plano mostra, do mais novo ao mais antigo. */
  previousDaily: SpendingDailyResponse[];
  /** Totais até o mês mostrado, do mais antigo ao mais novo. */
  monthly: SpendingMonthlyResponse;
  summary: SpendingSummaryResponse;
  budgets: BudgetSummaryResponse;
  transactions: TransactionListResponse;
  pendingAnomalies: AnomalyListResponse;
  accounts: AccountListResponse;
  categories: CategoryListResponse;
}

export function toSpendingScreen(sources: SpendingSources, now: Date): SpendingScreenResponse {
  const { daily, previousDaily, summary } = sources;
  const isClosed = daily.month < monthKeyInSaoPaulo(now);
  const previousMonth = previousMonthOf(daily.month);
  const pace = toSpendingPace(
    daily,
    previousDaily.find((month) => month.month === previousMonth) ?? null,
    isClosed,
  );
  const monthly = toMonthlyTotals(sources.monthly, daily, isClosed);
  const banks = [...new Set(sources.accounts.data.map((account) => account.institutionName))];
  const expenseCount = summary.categories.reduce((sum, category) => sum + category.count, 0);
  const labelSources = toLabelSources(
    sources.accounts.data,
    categoryNames(sources.categories.data),
    sources.pendingAnomalies,
  );
  return {
    hasAccounts: summary.hasAccounts,
    month: monthLabels(daily.month),
    isClosed,
    expenseCountLabel: countLabel(expenseCount, "gasto", "gastos"),
    bankCountLabel: countLabel(banks.length, "banco", "bancos"),
    banks,
    pace,
    monthly,
    weekdays: toWeekdayAverages(previousDaily),
    categories: toSpendingByCategory(summary),
    recentTransactions: sources.transactions.data.map((transaction) =>
      toLedgerEntry(transaction, labelSources, now),
    ),
    budgets: sources.budgets.items.filter(isCategoryBudget).map(toBudgetProgress),
    forecast: toMonthForecast({
      pace,
      monthly,
      daysInMonth: daily.daysInMonth,
      isClosed,
      previousMonthLabel: capitalize(monthName(previousMonth)),
    }),
  };
}

function previousMonthOf(month: string): string {
  return addMonthsToDayKey(`${month}-01`, -1).slice(0, 7);
}
