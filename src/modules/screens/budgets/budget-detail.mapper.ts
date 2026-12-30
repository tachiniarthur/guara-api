import type { MonthSpending } from "@/modules/insights/insights.service";
import {
  countLabel,
  dayLabel,
  joinWithAnd,
  moneyValue,
  monthLabels,
  monthName,
  shortMonthName,
  wholeMoneyLabel,
} from "@/shared/format";
import type {
  AccountListResponse,
  BudgetDetailScreenResponse,
  BudgetSummaryResponse,
  SpendingCategoryResponse,
} from "@/shared/schemas";
import { accountLabel, signedAmount, timeLabel } from "../transactions/transaction-days";
import { type CategoryBudgetSummary, numberOnly, toBudgetProgress } from "./budget-progress";
import { spentIn, toBudgetRow } from "./budgets-screen.mapper";
import { closedMonthsAverage } from "./category-average";

const COUNTED_TRANSACTIONS = 5;

export interface BudgetDetailSources {
  item: CategoryBudgetSummary;
  month: BudgetSummaryResponse["month"];
  /** Os meses do gráfico que o plano mostra, do mais antigo ao atual. */
  months: MonthSpending[];
  category: SpendingCategoryResponse;
  accounts: AccountListResponse;
}

export function toBudgetDetailScreen({
  item,
  month,
  months,
  category,
  accounts,
}: BudgetDetailSources): BudgetDetailScreenResponse {
  const { limitCents } = item.budget;
  const remainingCents = Math.max(limitCents - (item.spentCents ?? 0), 0);
  const { projectedCents } = item;
  return {
    month: monthLabels(month),
    budget: toBudgetRow(item),
    highlight: {
      usedPctLabel: `${Math.round(Number(item.usedPct ?? 0))}%`,
      remaining: moneyValue(remainingCents),
      projected:
        projectedCents !== null && projectedCents <= limitCents
          ? { cents: projectedCents, formatted: wholeMoneyLabel(projectedCents) }
          : null,
    },
    history: toHistory(item, months),
    notices: toNotices(item),
    countedTransactions: toCountedTransactions({ item, months, category, accounts }),
  };
}

function toHistory(
  { budget, categoryName }: CategoryBudgetSummary,
  months: readonly MonthSpending[],
): BudgetDetailScreenResponse["history"] {
  const { categoryId, limitCents } = budget;
  const rows = months.map(({ month }, index) => {
    const spentCents = spentIn(months[index]!, categoryId);
    const isCurrent = index === months.length - 1;
    return {
      month,
      label: `${shortMonthName(month)}${isCurrent ? "*" : ""}`,
      spentCents,
      spentLabel: numberOnly(spentCents),
      isOverLimit: spentCents > limitCents,
    };
  });
  const over = rows.filter((row) => row.isOverLimit).map((row) => monthName(row.month));
  const overNote =
    over.length === 0
      ? ""
      : ` · ${joinWithAnd(over)} ${over.length === 1 ? "passou" : "passaram"} do limite`;
  const description = rows
    .map(
      (row) =>
        `${shortMonthName(row.month)} ${wholeMoneyLabel(row.spentCents)}${row.isOverLimit ? " (estourou)" : ""}`,
    )
    .join(", ");
  return {
    subtitle: `Teto de ${wholeMoneyLabel(limitCents)}${overNote}`,
    footnote: toHistoryFootnote(months, categoryId),
    description: `${categoryName}: ${description}`,
    months: rows,
  };
}

/** "*novembro até hoje. Média dos 3 meses anteriores: R$ 910." */
function toHistoryFootnote(months: readonly MonthSpending[], categoryId: string): string {
  const current = months.at(-1);
  if (!current) return "";
  const untilToday = `*${monthName(current.month)} até hoje.`;
  const average = closedMonthsAverage(months, categoryId);
  if (average === null) return untilToday;
  const period = countLabel(average.monthCount, "mês anterior", "meses anteriores");
  return `${untilToday} Média dos ${period}: ${wholeMoneyLabel(average.cents)}.`;
}

function toNotices(item: CategoryBudgetSummary): BudgetDetailScreenResponse["notices"] {
  const { marks } = toBudgetProgress(item);
  return marks.map(({ amount, isReached }, index) => ({
    title:
      index === marks.length - 1
        ? `${amount.formatted} · teto`
        : `${amount.formatted} · ${index + 1}º de ${marks.length} avisos`,
    detail: isReached ? "Enviado este mês" : "Ainda não chegou",
    isSent: isReached,
  }));
}

function toCountedTransactions({
  months,
  category,
  accounts,
  item,
}: Omit<BudgetDetailSources, "month">): BudgetDetailScreenResponse["countedTransactions"] {
  const accountById = new Map(accounts.data.map((account) => [account.id, account]));
  const transactions = category.transactions.data;
  const totals = months
    .at(-1)
    ?.categories.find((total) => total.categoryId === item.budget.categoryId);
  return {
    countLabel: `${totals?.count ?? transactions.length} em ${monthName(category.month)}`,
    items: transactions.slice(0, COUNTED_TRANSACTIONS).map((transaction) => ({
      id: transaction.id,
      description: transaction.merchantName ?? transaction.description,
      detail: [
        dayLabel(transaction.occurredOn, "d 'de' MMMM"),
        timeLabel(transaction),
        accountLabel(accountById.get(transaction.accountId)),
      ]
        .filter((part) => part !== null)
        .join(" · "),
      amount: signedAmount(transaction),
    })),
  };
}
