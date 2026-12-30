import { moneyLabel, percentLabel } from "@/shared/format";
import type { PriceAlert, PriceAlertRowItem } from "@/shared/schemas";

const REACHED_PCT = 100;

/** O alerta como as listas mostram; os valores ficam na moeda do ativo. */
export function toPriceAlertRow(alert: PriceAlert): PriceAlertRowItem {
  const { id, symbol, direction, status } = alert;
  const target = moneyLabel(alert.targetPriceCents, alert.currency);
  if (status === "triggered") {
    const price = moneyLabel(alert.triggeredPriceCents, alert.currency);
    return {
      id,
      symbol,
      direction,
      status,
      condition: `Disparou a ${price} · alvo ${target}`,
      progressPct: REACHED_PCT,
      distanceLabel: "Disparou",
    };
  }
  const current = moneyLabel(alert.currentPriceCents, alert.currency);
  const distancePct = alert.distancePct === null ? null : Math.abs(Number(alert.distancePct));
  const movement = direction === "sell" ? "Quando subir a" : "Quando cair a";
  return {
    id,
    symbol,
    direction,
    status,
    condition: `${movement} ${target} · agora ${current}`,
    progressPct: distancePct === null ? 0 : Math.max(0, Math.round(REACHED_PCT - distancePct)),
    distanceLabel:
      distancePct === null ? "Sem cotação agora" : `Faltam ${percentLabel(distancePct)}`,
  };
}
