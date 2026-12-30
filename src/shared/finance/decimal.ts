/**
 * Decimal para dinheiro, taxas e porcentagens. Nada de float: valores entram como string (ou
 * number já vindo de API, convertido pelo seu texto) e só viram centavos inteiros no fim, com
 * arredondamento bancário (meio para o par).
 *
 * TS puro, sem Nest.
 */
import DecimalJs from "decimal.js";

export const Decimal = DecimalJs.clone({ precision: 40, rounding: DecimalJs.ROUND_HALF_EVEN });
export type Decimal = InstanceType<typeof Decimal>;
export type DecimalInput = Decimal | string | number;

/** Converte para Decimal. `number` passa pelo texto dele ("59.3"), não pelo binário. */
export function dec(value: DecimalInput): Decimal {
  return value instanceof Decimal
    ? value
    : new Decimal(typeof value === "number" ? String(value) : value);
}

/** Reais (ex.: preço da Brapi) para centavos inteiros. `null`/inválido vira `null`. */
export function reaisToCents(value: DecimalInput | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && !Number.isFinite(value)) return null;
  const cents = dec(value).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN);
  return cents.isFinite() ? cents.toNumber() : null;
}

/** Centavos para Decimal em reais. */
export function centsToReais(cents: number): Decimal {
  return dec(cents).dividedBy(100);
}

/** Arredonda reais para centavos inteiros (o último passo de um cálculo). */
export function roundToCents(reais: DecimalInput): number {
  return dec(reais).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN).toNumber();
}

/** Texto com casas fixas, sem "-0.00" quando um negativo pequeno arredonda para zero. */
export function toFixedText(value: DecimalInput, places: number): string {
  const rounded = dec(value).toDecimalPlaces(places, Decimal.ROUND_HALF_EVEN);
  return (rounded.isZero() ? rounded.abs() : rounded).toFixed(places);
}

/** Fração (0.1234) como porcentagem em string com `places` casas ("12.34"). */
export function toPercentString(fraction: DecimalInput, places = 2): string {
  return toFixedText(dec(fraction).times(100), places);
}

/** Porcentagem em string ("12.34") como fração (0.1234). */
export function percentToFraction(percent: DecimalInput): Decimal {
  return dec(percent).dividedBy(100);
}
