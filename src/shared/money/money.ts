/**
 * Dinheiro no Guará é sempre um inteiro de centavos (bigint no banco, number na API).
 * As contas com decimais ficam em `shared/finance`.
 *
 * Este arquivo é TS puro, sem dependência do Nest, para virar `packages/utils` no futuro.
 */

/** Inteiro de centavos. O alias documenta a intenção; a checagem real é `isCents`. */
export type Cents = number;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

export function isCents(value: unknown): value is Cents {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function assertCents(value: unknown, label = "valor"): asserts value is Cents {
  if (!isCents(value)) {
    throw new MoneyError(`${label} precisa ser um inteiro de centavos`);
  }
}

/** "R$ 1.234,56" (e "-R$ 10,50"), com aritmética inteira. Para textos ao usuário. */
export function formatBRL(cents: Cents): string {
  return formatMoney(cents, "BRL");
}

/** Símbolo de cada moeda nos textos (padrão brasileiro: "US$" para o dólar). */
const CURRENCY_SYMBOLS: Record<string, string> = { BRL: "R$", USD: "US$" };

/**
 * Valor em centavos de qualquer moeda no formato brasileiro: "US$ 1.234,56", "R$ 10,50".
 * Moeda sem símbolo conhecido usa o código ("EUR 10,00").
 */
export function formatMoney(cents: Cents, currency: string): string {
  assertCents(cents);
  const symbol = CURRENCY_SYMBOLS[currency] ?? currency;
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const units = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const fraction = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${symbol} ${units},${fraction}`;
}
