import { dayKeyInSaoPaulo, monthKeyInSaoPaulo } from "@/shared/dates";
import {
  EMPTY_LABEL,
  countLabel,
  moneyValue,
  monthName,
  monthYearLabel,
  wholeMoneyLabel,
  wholeMoneyValue,
  perMonthLabel,
} from "@/shared/format";
import type {
  Goal,
  GoalPositionOptionsResponse,
  GoalPreviewQuery,
  GoalPreviewResponse,
  GoalsScreenResponse,
  SpendingMonthlyResponse,
} from "@/shared/schemas";
import { simpleGoalPace } from "@/shared/simulations";
import { type GoalPosition, goalStatus, monthlyCentsOf, toGoalView } from "./goal-view";

export interface GoalsScreenSources {
  goals: readonly Goal[];
  positions: readonly GoalPosition[];
  /** Só o último mês conta. */
  monthly: SpendingMonthlyResponse;
  /** Quantas metas o plano permite; `null` = sem limite. */
  limit: number | null;
}

export function toGoalsScreen(
  { goals, positions, monthly, limit }: GoalsScreenSources,
  now: Date,
): GoalsScreenResponse {
  const today = dayKeyInSaoPaulo(now);
  const open = goals.filter((goal) => goal.progress.achieved !== true);
  const savedCents = goals.reduce((sum, goal) => sum + (goal.progress.currentCents ?? 0), 0);
  const plannedCents = open.reduce((sum, goal) => sum + (monthlyCentsOf(goal) ?? 0), 0);
  const currentMonth = monthly.months.at(-1);
  return {
    goals: goals.map((goal) => toGoalView(goal, positions, today)),
    summary: {
      saved: wholeMoneyValue(savedCents),
      plannedMonthlyLabel: open.length === 0 ? EMPTY_LABEL : perMonthLabel(plannedCents),
      plannedMonthlyNote: `para ${countLabel(open.length, "meta", "metas")} em andamento`,
      monthBalance: wholeMoneyValue(currentMonth?.balanceCents ?? null),
      monthBalanceNote: `em ${monthName(currentMonth?.month ?? monthKeyInSaoPaulo(now))}`,
      tip: toTip(goals, today),
    },
    usage: toUsage(goals.length, limit),
  };
}

/** A meta aberta de prazo mais próximo, e quantas já foram atingidas. */
function toTip(goals: readonly Goal[], today: string): string {
  const achievedCount = goals.filter((goal) => goalStatus(goal, today) === "achieved").length;
  const [nearest] = goals
    .filter((goal) => goalStatus(goal, today) === "in_progress")
    .sort((a, b) => (a.targetDate < b.targetDate ? -1 : 1));
  if (!nearest) {
    const overdue = goals.find((goal) => goalStatus(goal, today) === "overdue");
    return overdue
      ? `O prazo de ${overdue.name} já passou. Corrija a data para voltar a acompanhar.`
      : "Todas as metas foram atingidas. Que tal criar a próxima?";
  }
  const achieved =
    achievedCount === 0
      ? ""
      : `${achievedCount === 1 ? "Uma meta já foi atingida" : `${achievedCount} metas já foram atingidas`}. `;
  const monthlyCents = monthlyCentsOf(nearest);
  const pace =
    monthlyCents === null ? "." : `: pede cerca de ${wholeMoneyLabel(monthlyCents)} por mês.`;
  return `${achieved}A mais próxima é ${nearest.name}, até ${monthYearLabel(nearest.targetDate)}${pace}`;
}

function toUsage(count: number, limit: number | null): GoalsScreenResponse["usage"] {
  if (limit === null) {
    return { label: countLabel(count, "meta", "metas"), canCreate: true, limitNote: null };
  }
  const canCreate = count < limit;
  return {
    label: `${count} de ${limit} metas do plano`,
    canCreate,
    limitNote: canCreate
      ? null
      : `Você usa ${limit === 1 ? "a meta" : `as ${limit} metas`} do seu plano.`,
  };
}

export function toGoalPositionOptions(
  positions: readonly GoalPosition[],
): GoalPositionOptionsResponse {
  return {
    data: positions.map(({ id, symbol, name, valueCents }) => ({
      id,
      label: symbol ? `${symbol} · ${name}` : name,
      value: moneyValue(valueCents),
    })),
  };
}

/** A prévia da meta nova: o que falta e quanto dá por mês, sem rendimento. */
export function toGoalPreview(
  query: GoalPreviewQuery,
  positions: readonly GoalPosition[],
  now: Date,
): GoalPreviewResponse {
  const { positionIds } = query;
  const currentCents = positionIds
    ? positions
        .filter((position) => positionIds.includes(position.id))
        .reduce((sum, position) => sum + (position.valueCents ?? 0), 0)
    : query.currentAmountCents;
  const pace = simpleGoalPace({
    targetCents: query.targetCents,
    targetDate: query.targetDate,
    currentCents,
    today: dayKeyInSaoPaulo(now),
  });
  return {
    remaining: moneyValue(pace.remainingCents),
    monthsLabel: countLabel(pace.months, "mês", "meses"),
    monthly: moneyValue(pace.monthlyCents),
  };
}
