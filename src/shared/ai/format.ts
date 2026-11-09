/**
 * Valores como as tools devolvem ao modelo: já formatados em pt-BR, para ele não converter
 * centavos (e errar). Ausente continua `null`. TS puro, sem Nest.
 */
import { formatBRL, formatMoney } from "../money";

export const brl = (cents: number | null): string | null =>
  cents === null ? null : formatBRL(cents);

/** Centavos na moeda indicada ("US$ 350,79"), para ativos de fora. */
export const money = (cents: number | null, currency: string): string | null =>
  cents === null ? null : formatMoney(cents, currency);

/** "12.34" → "12,34%". */
export const pct = (value: string | null): string | null =>
  value === null ? null : `${value.replace(".", ",")}%`;
