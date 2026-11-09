/**
 * Dinheiro no Guará é sempre um inteiro de centavos (bigint no banco, number na API).
 * Nada aqui passa por float: a conversão de texto é feita dígito a dígito.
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

const SIMPLE = /^(\d+)(?:[.,](\d{1,2}))?$/;
const GROUPED_COMMA_DECIMAL = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/; // 1.234.567,89
const GROUPED_DOT_DECIMAL = /^(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/; // 1,234,567.89

/**
 * Converte um decimal em texto para centavos, sem float.
 *
 * Aceita "1234,56", "1234.56", "-10,5", "1.234,56" e "1,234.56". Rejeita mais de duas casas
 * decimais e formatos ambíguos como "1.234" (milhar ou decimal?), em vez de adivinhar.
 */
export function parseDecimalToCents(input: string): Cents {
  const raw = input.trim().replace(/\s+/g, "");
  if (raw === "") {
    throw new MoneyError("valor vazio");
  }

  const negative = raw.startsWith("-");
  const body = negative || raw.startsWith("+") ? raw.slice(1) : raw;

  let integerPart: string | undefined;
  let fractionPart: string | undefined;

  // Um único separador seguido de 3 dígitos é ambíguo ("1.234" pode ser mil e duzentos).
  if (/^\d+[.,]\d{3}$/.test(body)) {
    throw new MoneyError(`valor ambíguo: "${input}"`);
  }

  const grouped = GROUPED_COMMA_DECIMAL.exec(body) ?? GROUPED_DOT_DECIMAL.exec(body);
  if (grouped) {
    integerPart = grouped[1]?.replace(/[.,]/g, "");
    fractionPart = grouped[2];
  } else {
    const simple = SIMPLE.exec(body);
    if (!simple) {
      throw new MoneyError(`valor inválido: "${input}"`);
    }
    integerPart = simple[1];
    fractionPart = simple[2];
  }

  const digits = `${integerPart ?? "0"}${(fractionPart ?? "").padEnd(2, "0")}`;
  const cents = BigInt(digits) * (negative ? -1n : 1n);
  return fromBigInt(cents);
}

/** Soma centavos garantindo que todos são inteiros e que o total não estoura. */
export function sumCents(...values: Cents[]): Cents {
  let total = 0n;
  for (const [index, value] of values.entries()) {
    assertCents(value, `parcela ${index}`);
    total += BigInt(value);
  }
  return fromBigInt(total);
}

/** Converte bigint (como vem do banco em modo bigint) para centavos seguros. */
export function fromBigInt(value: bigint): Cents {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new MoneyError("valor fora do intervalo seguro");
  }
  // `Number(-0n)` é 0, então não há -0 aqui.
  return Number(value);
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
