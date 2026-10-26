import type { DashboardResponse, Goal, PriceAlert } from "@/shared/schemas";

type Data<K extends keyof DashboardResponse> = NonNullable<
  Extract<DashboardResponse[K], { data: unknown }>["data"]
>;

/** Pontos da evolução da carteira, em ordem de data. */
interface EvolutionPoint {
  date: string;
  valueCents: number;
}

/**
 * Variação dos investimentos no mês: último ponto contra a foto do fim do mês anterior (o último
 * ponto antes do dia 1). `null` sem essa foto (carteira começou neste mês ou sem pontos).
 */
export function investmentsMonthChange(points: EvolutionPoint[], today: string): number | null {
  const monthStart = `${today.slice(0, 7)}-01`;
  const before = points.filter((point) => point.date < monthStart);
  const baseline = before[before.length - 1];
  const last = points[points.length - 1];
  if (!baseline || !last || last.date < monthStart) return null;
  return last.valueCents - baseline.valueCents;
}

/** Metas: total, atingidas e as três de prazo mais próximo ainda abertas. */
export function goalsBlock(goals: Goal[]): Data<"goals"> {
  const open = goals
    .filter((goal) => goal.progress.achieved !== true)
    .sort((a, b) => (a.targetDate < b.targetDate ? -1 : a.targetDate > b.targetDate ? 1 : 0));
  return {
    count: goals.length,
    achieved: goals.filter((goal) => goal.progress.achieved === true).length,
    items: open.slice(0, 3).map((goal) => ({
      id: goal.id,
      name: goal.name,
      targetCents: goal.targetCents,
      targetDate: goal.targetDate,
      currentCents: goal.progress.currentCents,
      pct: goal.progress.pct,
    })),
  };
}

/** Alertas ativos com cotação, do mais perto ao mais longe do alvo (até 3). */
export function priceAlertsBlock(alerts: PriceAlert[], activeCount: number): Data<"priceAlerts"> {
  const near = alerts
    .flatMap((alert) =>
      alert.status === "active" && alert.currentPriceCents !== null && alert.distancePct !== null
        ? [{ alert, currentPriceCents: alert.currentPriceCents, distancePct: alert.distancePct }]
        : [],
    )
    .sort((a, b) => Math.abs(Number(a.distancePct)) - Math.abs(Number(b.distancePct)));
  return {
    activeCount,
    nearTarget: near.slice(0, 3).map(({ alert, currentPriceCents, distancePct }) => ({
      id: alert.id,
      symbol: alert.symbol,
      assetName: alert.assetName,
      direction: alert.direction,
      targetPriceCents: alert.targetPriceCents,
      currentPriceCents,
      distancePct,
    })),
  };
}
