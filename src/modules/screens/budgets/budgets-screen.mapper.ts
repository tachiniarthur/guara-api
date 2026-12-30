import type { MonthSpending } from "@/modules/insights/insights.service";
import {
  capitalize,
  countLabel,
  moneyLabel,
  moneyValue,
  monthLabels,
  monthName,
  wholeMoneyLabel,
} from "@/shared/format";
import type {
  BudgetRow,
  BudgetSituation,
  BudgetSummaryResponse,
  BudgetsScreenResponse,
} from "@/shared/schemas";
import { addMonthsToMonthKey } from "@/shared/dates";
import { type CategoryBudgetSummary, isCategoryBudget, toBudgetProgress } from "./budget-progress";

/** Na página de tetos, "perto do teto" começa aqui (o primeiro aviso é só nos 80%). */
const NEAR_LIMIT_PCT = 70;
const FULL_PERCENT = 100;

export interface BudgetsScreenSources {
  budgets: BudgetSummaryResponse;
  /** Os meses anteriores que o plano mostra, do mais novo ao mais antigo. */
  previousMonths: MonthSpending[];
}

export function toBudgetsScreen({
  budgets,
  previousMonths,
}: BudgetsScreenSources): BudgetsScreenResponse {
  const categoryBudgets = budgets.items.filter(isCategoryBudget);
  const restartLabel = `1º de ${monthName(addMonthsToMonthKey(budgets.month, 1))}`;
  const items = categoryBudgets.map(toBudgetRow);
  return {
    month: monthLabels(budgets.month),
    restartLabel,
    summary: toSummary(categoryBudgets, restartLabel),
    items,
    tightest: toTightest(items),
    previousMonths: previousMonths.map((month) => toPreviousMonth(month, categoryBudgets)),
  };
}

export function toBudgetRow(item: CategoryBudgetSummary): BudgetRow {
  const usedPct = Number(item.usedPct ?? 0);
  const spentCents = item.spentCents ?? 0;
  const { limitCents } = item.budget;
  return {
    ...toBudgetProgress(item),
    situation: toSituation(usedPct),
    exactSpent: moneyValue(spentCents),
    exactLimit: moneyValue(limitCents),
    summary: describeBudget({
      usedPct,
      remainingCents: limitCents - spentCents,
      projectedCents: item.projectedCents,
      limitCents,
    }),
  };
}

/** Quanto se gastou da categoria num mês. */
export function spentIn(month: MonthSpending, categoryId: string): number {
  return month.categories.find((item) => item.categoryId === categoryId)?.spentCents ?? 0;
}

function toSituation(usedPct: number): BudgetSituation {
  if (usedPct < NEAR_LIMIT_PCT) return "on_track";
  return usedPct < FULL_PERCENT ? "near_limit" : "exceeded";
}

interface BudgetNumbers {
  usedPct: number;
  remainingCents: number;
  projectedCents: number | null;
  limitCents: number;
}

/** "74% · Faltam R$ 258,00 · no ritmo atual, fecha perto de R$ 960". */
function describeBudget({ usedPct, remainingCents, projectedCents, limitCents }: BudgetNumbers) {
  const percent = `${Math.round(usedPct)}%`;
  if (remainingCents < 0) return `${percent} · ${moneyLabel(-remainingCents)} acima do teto`;
  const remaining = `${percent} · Faltam ${moneyLabel(remainingCents)}`;
  if (projectedCents === null) return remaining;
  if (projectedCents > limitCents) return `${remaining} · no ritmo atual, passa do teto`;
  return `${remaining} · no ritmo atual, fecha perto de ${wholeMoneyLabel(projectedCents)}`;
}

function toSummary(
  items: readonly CategoryBudgetSummary[],
  restartLabel: string,
): BudgetsScreenResponse["summary"] {
  const spentCents = items.reduce((sum, item) => sum + (item.spentCents ?? 0), 0);
  const limitCents = items.reduce((sum, item) => sum + item.budget.limitCents, 0);
  const usedPct = limitCents > 0 ? (spentCents / limitCents) * FULL_PERCENT : 0;
  return {
    activeCountLabel: countLabel(items.length, "teto ativo", "tetos ativos"),
    spent: moneyValue(spentCents),
    limit: moneyValue(limitCents),
    usedPct: Math.round(usedPct * 10) / 10,
    note: `${Math.round(usedPct)}% do total dos tetos · recomeçam no dia ${restartLabel}`,
  };
}

function toTightest(items: readonly BudgetRow[]): BudgetsScreenResponse["tightest"] {
  const [tightest] = items
    .filter((item) => item.situation !== "on_track")
    .sort((a, b) => b.usedPct - a.usedPct);
  if (!tightest) return null;
  const { categoryId, categoryName, usedPct } = tightest;
  return {
    categoryId,
    categoryName,
    text: `${categoryName} já está em ${Math.round(usedPct)}% do teto.`,
  };
}

/** Como os tetos de hoje teriam ficado num mês anterior. */
function toPreviousMonth(
  month: MonthSpending,
  budgets: readonly CategoryBudgetSummary[],
): BudgetsScreenResponse["previousMonths"][number] {
  const exceeded = budgets.flatMap(({ budget, categoryName }) => {
    const spentCents = spentIn(month, budget.categoryId);
    return spentCents > budget.limitCents
      ? [`${categoryName}: ${wholeMoneyLabel(spentCents)} de ${wholeMoneyLabel(budget.limitCents)}`]
      : [];
  });
  return {
    month: month.month,
    name: capitalize(monthName(month.month)),
    note: exceeded.length === 0 ? "Nenhum teto estourado" : exceeded.join(" · "),
    hasExceeded: exceeded.length > 0,
  };
}
