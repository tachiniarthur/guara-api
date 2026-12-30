import {
  EMPTY_LABEL,
  countLabel,
  dateLabel,
  dayLabel,
  moneyValue,
  monthYearLabel,
  wholeMoneyLabel,
  wholeMoneyValue,
  yearlyRateLabel,
} from "@/shared/format";
import type { Goal, GoalScreenResponse, Position } from "@/shared/schemas";

const MILESTONES = [25, 50, 75, 100];

const STATUS_LABELS: Record<GoalScreenResponse["status"], string> = {
  in_progress: "Em andamento",
  achieved: "Concluída",
  overdue: "Prazo vencido",
};

/** Só o que a meta mostra de cada posição. */
export type GoalPosition = Pick<Position, "id" | "symbol" | "name" | "valueCents">;

/** Uma meta como as telas mostram. `today` é o dia de São Paulo (YYYY-MM-DD). */
export function toGoalView(
  goal: Goal,
  positions: readonly GoalPosition[],
  today: string,
): GoalScreenResponse {
  const { progress, assumptions } = goal;
  const status = goalStatus(goal, today);
  const progressPct = toProgressPct(goal);
  const linked = goal.positionIds.map((id) => ({
    id,
    position: positions.find((position) => position.id === id),
  }));
  return {
    id: goal.id,
    name: goal.name,
    source: goal.progressSource,
    sourceLabel: sourceLabel(
      goal,
      linked.flatMap(({ position }) => (position ? [positionShortName(position)] : [])),
    ),
    status,
    statusLabel: STATUS_LABELS[status],
    saved: wholeMoneyValue(progress.currentCents),
    target: wholeMoneyValue(goal.targetCents),
    remaining: moneyValue(progress.remainingCents),
    progressPct,
    monthlyLabel: monthlyLabel(goal),
    dueLabel: `até ${monthYearLabel(goal.targetDate)}`,
    targetDateLabel: dayLabel(goal.targetDate),
    timeLeftLabel: timeLeftLabel(goal, today),
    targetToday: goal.targetTodayCents === null ? null : moneyValue(goal.targetTodayCents),
    milestones: MILESTONES.map((percent) => ({
      percent,
      title: percent === 100 ? "Meta completa" : `${percent}% da meta`,
      isReached: progressPct >= percent,
    })),
    positions: linked.map(({ id, position }) => ({
      id,
      name: position ? positionShortName(position) : "Posição",
      value: moneyValue(position?.valueCents ?? null),
    })),
    unvaluedPositionsNote: unvaluedNote(progress.unvaluedPositions),
    assumptions: assumptions
      ? [
          {
            label: "Rendimento estimado",
            value: yearlyRateLabel(Number(assumptions.annualReturnPct)),
          },
          {
            label: "Inflação estimada",
            value: yearlyRateLabel(Number(assumptions.annualInflationPct)),
          },
        ]
      : [],
    assumptionsReason: assumptions?.annualReturnReason ?? null,
    disclaimer: goal.disclaimer,
    createdLabel: `Criada em ${dateLabel(goal.createdAt)}`,
    form: {
      name: goal.name,
      targetCents: goal.targetCents,
      targetDate: goal.targetDate,
      progressSource: goal.progressSource,
      currentAmountCents: goal.currentAmountCents,
      positionIds: goal.positionIds,
    },
  };
}

export function goalStatus(goal: Goal, today: string): GoalScreenResponse["status"] {
  if (goal.progress.achieved === true) return "achieved";
  return goal.targetDate < today ? "overdue" : "in_progress";
}

/** Só a meta atingida chega a 100%: 99,6% não vira "completa" no arredondamento. */
function toProgressPct({ progress }: Goal): number {
  if (progress.achieved === true) return 100;
  return Math.min(99, Math.round(Number(progress.pct ?? 0)));
}

/** O que falta guardar por mês, em valores de hoje. */
export function monthlyCentsOf(goal: Goal): number | null {
  return goal.progress.requiredContribution?.monthlyTodayCents ?? null;
}

function monthlyLabel(goal: Goal): string {
  if (goal.progress.achieved === true) return "meta atingida";
  const monthlyCents = monthlyCentsOf(goal);
  return monthlyCents === null ? EMPTY_LABEL : `${wholeMoneyLabel(monthlyCents)}/mês`;
}

function sourceLabel(goal: Goal, positionNames: string[]): string {
  if (goal.progressSource === "manual") return "Valor informado por você";
  return positionNames.join(" · ") || "Posições da carteira";
}

function positionShortName({ symbol, name }: GoalPosition): string {
  return symbol ?? name;
}

function timeLeftLabel(goal: Goal, today: string): string {
  if (goal.targetDate < today) return "prazo vencido";
  const { monthsLeft } = goal.progress;
  if (monthsLeft === 0) return "falta menos de 1 mês";
  return monthsLeft === 1 ? "falta 1 mês" : `faltam ${monthsLeft} meses`;
}

function unvaluedNote(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? "1 posição está sem valor e não entra no guardado."
    : `${countLabel(count, "posição", "posições")} estão sem valor e não entram no guardado.`;
}
