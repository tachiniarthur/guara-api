/**
 * Vencimento do consentimento de Open Finance (E11). TS puro, sem Nest.
 */
import { dayKeyInSaoPaulo } from "../dates";

/** A partir de quantos dias antes do vencimento a conexão fica `expiring` e o usuário é avisado. PROVISÓRIO. */
export const CONSENT_WARNING_DAYS = 7;

export type ConsentState = "active" | "expiring" | "expired";

/** Dias de calendário (São Paulo) de hoje até o dia do vencimento; negativo depois dele. */
export function daysUntil(expiresAt: Date, now: Date): number {
  const ms =
    Date.parse(`${dayKeyInSaoPaulo(expiresAt)}T00:00:00Z`) -
    Date.parse(`${dayKeyInSaoPaulo(now)}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** Estado do consentimento: vencido no instante do vencimento; `expiring` nos 7 dias antes. */
export function consentState(expiresAt: Date, now: Date): ConsentState {
  if (expiresAt.getTime() <= now.getTime()) return "expired";
  return daysUntil(expiresAt, now) <= CONSENT_WARNING_DAYS ? "expiring" : "active";
}
