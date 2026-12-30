import { UNCATEGORIZED_NAME, categoryNames } from "@/shared/categories";
import { monthKeyInSaoPaulo } from "@/shared/dates";
import {
  EMPTY_LABEL,
  countLabel,
  greetingLabel,
  moneyValue,
  monthLabels,
  monthName,
  relativeDayLabel,
  signedPercentLabel,
  updatedAgoLabel,
  weekdayDateLabel,
  wholeMoneyLabel,
  wholeMoneyValue,
  withSign,
} from "@/shared/format";
import type {
  AllocationResponse,
  AnomalyListResponse,
  BudgetSummaryResponse,
  CategoryBudgetItem,
  CategoryListResponse,
  DashboardResponse,
  GoalListResponse,
  HomeScreenResponse,
  HomeSummary,
  MeResponse,
  RecentTransaction,
  SpendingDailyResponse,
  SpendingMonthlyResponse,
  SpendingSummaryResponse,
  Subscription,
  TransactionListResponse,
} from "@/shared/schemas";
import { rowBase } from "../transactions/transaction-days";
import { toMonthCashFlow, toYearCashFlow } from "./home-cash-flow";
import { toOverview } from "./home-overview";
import { toPendingItems } from "./home-pending-items";

/** Categorias com teto mostradas no Início. */
const MAX_CATEGORY_BUDGETS = 4;

/** O que os outros módulos devolvem e o Início mostra. */
export interface HomeSources {
  dashboard: DashboardResponse;
  daily: SpendingDailyResponse;
  monthly: SpendingMonthlyResponse;
  spending: SpendingSummaryResponse;
  budgets: BudgetSummaryResponse;
  transactions: TransactionListResponse;
  anomalies: AnomalyListResponse;
  activeSubscriptions: readonly Subscription[];
  allocation: AllocationResponse;
  goals: GoalListResponse;
  categories: CategoryListResponse;
  me: MeResponse;
}

export function toHomeScreen(sources: HomeSources, now: Date): HomeScreenResponse {
  const { dashboard, anomalies, budgets } = sources;
  const month = monthLabels(monthKeyInSaoPaulo(now));
  return {
    generatedAt: now.toISOString(),
    hasAccounts: dashboard.accounts.reason !== "not_connected",
    greeting: toGreeting(sources.me, now),
    dateLabel: weekdayDateLabel(now),
    month,
    updatedLabel: toUpdatedLabel(dashboard, now),
    unreadNotifications: dashboard.notifications.data?.unreadCount ?? 0,
    summary: toSummary(dashboard, sources.monthly),
    cashFlow: {
      month: toMonthCashFlow(sources.daily, dashboard),
      year: toYearCashFlow(sources.monthly, now),
    },
    pendingItems: toPendingItems(anomalies, budgets, sources.activeSubscriptions),
    overview: toOverview(dashboard, sources.allocation, sources.goals, month.name),
    categoryBudgets: toCategoryBudgets(sources.spending, budgets),
    recentTransactions: toRecentTransactions(sources, now),
  };
}

function toGreeting(me: MeResponse, now: Date): string {
  const firstName = me.displayName?.trim().split(/\s+/)[0];
  return firstName ? `${greetingLabel(now)}, ${firstName}.` : `${greetingLabel(now)}.`;
}

function toUpdatedLabel(dashboard: DashboardResponse, now: Date): string | null {
  const connections = dashboard.connectBanks.data;
  const updated = updatedAgoLabel(connections?.lastSyncedAt ?? null, now);
  return updated && `${updated} · ${countLabel(connections?.connected ?? 0, "banco", "bancos")}`;
}

/** Saldo das contas e entradas, saídas e sobra do mês contra o mês anterior. */
function toSummary(dashboard: DashboardResponse, monthly: SpendingMonthlyResponse): HomeSummary {
  const accounts = dashboard.accounts.data;
  const banks = new Set(
    (accounts?.items ?? [])
      .filter((account) => account.type !== "credit_card")
      .map((account) => account.institutionName),
  );
  const current = monthly.months.at(-1);
  const previous = monthly.months.at(-2);
  const income = current?.incomeCents ?? null;
  const spent = current?.spentCents ?? null;
  const left = current?.balanceCents ?? null;
  const previousLeft = previous?.balanceCents ?? null;
  const previousName = previous ? monthName(previous.month) : "";
  const leftChange = left === null || previousLeft === null ? null : left - previousLeft;
  return {
    balance: moneyValue(accounts?.totalCents ?? null),
    balanceLabel: `Saldo em ${countLabel(banks.size, "banco", "bancos")}`,
    rows: [
      {
        id: "income",
        label: "Entradas",
        amount: moneyValue(income),
        changeLabel: changeLabel(income, previous?.incomeCents ?? null, previousName),
      },
      {
        id: "spent",
        label: "Saídas",
        amount: moneyValue(spent),
        changeLabel: changeLabel(spent, previous?.spentCents ?? null, previousName),
      },
      {
        id: "left",
        label: "Sobrou no mês",
        amount: moneyValue(left),
        changeLabel:
          leftChange === null
            ? EMPTY_LABEL
            : `${withSign(leftChange, wholeMoneyLabel(Math.abs(leftChange)))} vs ${previousName}`,
      },
    ],
  };
}

/** "+10% vs outubro"; sem mês anterior (ou zerado) não há comparação. */
function changeLabel(current: number | null, previous: number | null, previousName: string) {
  if (current === null || previous === null || previous === 0) return EMPTY_LABEL;
  const percent = ((current - previous) / Math.abs(previous)) * 100;
  return `${signedPercentLabel(percent)} vs ${previousName}`;
}

/** As categorias com teto em que mais se gastou no mês. */
function toCategoryBudgets(
  spending: SpendingSummaryResponse,
  budgets: BudgetSummaryResponse,
): CategoryBudgetItem[] {
  const budgetByCategory = new Map(budgets.items.map((item) => [item.budget.categoryId, item]));
  return spending.categories
    .flatMap(({ categoryId, name, spentCents }) => {
      const item = categoryId === null ? undefined : budgetByCategory.get(categoryId);
      if (categoryId === null || !item) return [];
      return [
        {
          categoryId,
          name,
          spent: wholeMoneyValue(spentCents),
          limit: wholeMoneyValue(item.budget.limitCents),
          usedPct: Math.round(Number(item.usedPct ?? 0)),
        },
      ];
    })
    .slice(0, MAX_CATEGORY_BUDGETS);
}

function toRecentTransactions(
  { transactions, anomalies, categories }: HomeSources,
  now: Date,
): RecentTransaction[] {
  const { nameOf } = categoryNames(categories.data);
  const unusualIds = new Set(anomalies.data.map((anomaly) => anomaly.transaction.id));
  return transactions.data.map((transaction) => {
    const row = rowBase(transaction, { unusualIds });
    const category = nameOf.get(transaction.categoryId ?? "") ?? UNCATEGORIZED_NAME;
    return {
      ...row,
      detail: row.isUnusual
        ? "Fora do padrão"
        : `${category} · ${relativeDayLabel(transaction.occurredOn, now)}`,
    };
  });
}
