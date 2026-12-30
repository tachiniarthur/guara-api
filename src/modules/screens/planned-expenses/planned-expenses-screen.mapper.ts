import {
  countLabel,
  joinWithAnd,
  moneyLabel,
  moneyValue,
  monthLabels,
  monthName,
} from "@/shared/format";
import type {
  PlannedExpense,
  PlannedExpenseSuggestion,
  PlannedExpenseSuggestionsScreenResponse,
  PlannedExpensesScreenResponse,
  SpendingProjectionResponse,
  SpendingProjectionScreenResponse,
} from "@/shared/schemas";

/** Quantos meses de uma sugestão a frase cita. */
const CITED_MONTHS = 3;

const KIND_LABELS = { subscription: "Assinatura", planned: "Gasto futuro" } as const;

export function toPlannedExpensesScreen(
  expenses: readonly PlannedExpense[],
  currentMonth: string,
): PlannedExpensesScreenResponse {
  return {
    summary: summaryLabel(expenses.filter((expense) => isOngoing(expense, currentMonth))),
    items: expenses.map((expense) => ({
      id: expense.id,
      name: expense.name,
      amount: moneyValue(expense.amountCents),
      periodLabel: periodLabel(expense),
      startMonth: expense.startMonth,
      endMonth: expense.endMonth,
      isDetected: expense.source === "detected",
    })),
  };
}

export function toSuggestionsScreen(
  suggestions: readonly PlannedExpenseSuggestion[],
): PlannedExpenseSuggestionsScreenResponse {
  return {
    items: suggestions.map((suggestion) => ({
      key: suggestion.key,
      name: suggestion.name,
      amount: moneyValue(suggestion.amountCents),
      streakLabel: countLabel(suggestion.months.length, "mês seguido", "meses seguidos"),
      monthsLabel: joinWithAnd(suggestion.months.slice(-CITED_MONTHS).map(monthName)),
    })),
  };
}

export function toProjectionScreen(
  projection: SpendingProjectionResponse,
  plannedCount: number,
): SpendingProjectionScreenResponse {
  return {
    plannedCount,
    months: projection.months.map((month) => ({
      month: month.month,
      labels: monthLabels(month.month),
      total: moneyValue(month.totalCents),
      subscriptions: moneyValue(month.subscriptionsCents),
      planned: moneyValue(month.plannedCents),
      items: month.items.map((item) => ({
        kind: item.kind,
        id: item.id,
        name: item.name,
        kindLabel: KIND_LABELS[item.kind],
        amount: moneyValue(item.amountCents),
      })),
    })),
  };
}

/** Ainda conta em algum mês depois do atual. */
function isOngoing(expense: PlannedExpense, currentMonth: string): boolean {
  return expense.endMonth === null || expense.endMonth > currentMonth;
}

function summaryLabel(ongoing: readonly PlannedExpense[]): string | null {
  if (ongoing.length === 0) return null;
  const totalCents = ongoing.reduce((total, expense) => total + expense.amountCents, 0);
  const count = countLabel(ongoing.length, "gasto", "gastos");
  return `${count} · ${moneyLabel(totalCents)} por mês enquanto todos valem`;
}

function periodLabel({ startMonth, endMonth }: PlannedExpense): string {
  const start = monthLabels(startMonth).short.toLowerCase();
  if (endMonth === null) return `a partir de ${start}, sem data de fim`;
  return `${start} → ${monthLabels(endMonth).short.toLowerCase()}`;
}
