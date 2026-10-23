/**
 * Valores como as tools devolvem ao modelo: já formatados em pt-BR, para ele não converter
 * centavos (e errar). Ausente continua `null`. TS puro, sem Nest.
 */
import { formatBRL } from "../money";

export const brl = (cents: number | null): string | null =>
  cents === null ? null : formatBRL(cents);

/** "12.34" → "12,34%". */
export const pct = (value: string | null): string | null =>
  value === null ? null : `${value.replace(".", ",")}%`;
