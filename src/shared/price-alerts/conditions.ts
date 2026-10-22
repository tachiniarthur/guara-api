/**
 * Regra dos alertas de preço, sem Nest. Compra: avisar quando o preço cair até o alvo
 * (preço ≤ alvo). Venda: quando subir até o alvo (preço ≥ alvo).
 */
import { dec, toPercentString } from "../finance/decimal";

export const ALERT_DIRECTIONS = ["buy", "sell"] as const;
export type AlertDirection = (typeof ALERT_DIRECTIONS)[number];
export const ALERT_STATUSES = ["active", "triggered"] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

/** A condição do alerta está satisfeita com este preço? */
export function isAlertConditionMet(
  direction: AlertDirection,
  priceCents: number,
  targetPriceCents: number,
): boolean {
  return direction === "buy" ? priceCents <= targetPriceCents : priceCents >= targetPriceCents;
}

export interface AlertDistance {
  /** alvo − preço atual: negativo = o preço precisa cair; positivo = precisa subir. */
  distanceCents: number;
  /** A mesma distância em % do preço atual, com 2 casas. */
  distancePct: string;
}

/** Distância até o alvo. Sem preço atual (ou preço zero), `null`. */
export function alertDistance(
  priceCents: number | null,
  targetPriceCents: number,
): AlertDistance | null {
  if (priceCents === null || priceCents <= 0) return null;
  const distanceCents = targetPriceCents - priceCents;
  return {
    distanceCents,
    distancePct: toPercentString(dec(distanceCents).dividedBy(priceCents)),
  };
}
