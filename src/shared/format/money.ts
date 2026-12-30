import { type Cents, formatMoney } from "../money";

/** Travessão mostrado quando não há valor. */
export const EMPTY_LABEL = "—";

/** Espaço que não quebra a linha entre o símbolo da moeda e o número. */
const NON_BREAKING_SPACE = "\u00a0";
const ONE_MILLION_CENTS = 100_000_000;

/** Centavos como texto de tela ("R$ 1.234,56", "US$ 350,79"); ausente: "—". */
export function moneyLabel(cents: Cents | null, currency = "BRL"): string {
  return cents === null
    ? EMPTY_LABEL
    : formatMoney(cents, currency).replace(" ", NON_BREAKING_SPACE);
}

/** Como `moneyLabel`, arredondado para a unidade e sem centavos ("R$ 1.249"). */
export function wholeMoneyLabel(cents: number | null): string {
  if (cents === null) return EMPTY_LABEL;
  return moneyLabel(roundToWholeUnits(cents)).replace(/,00$/, "");
}

/** O número sem o símbolo da moeda, para o texto em cima das barras ("1.234,56"). */
export function plainAmountLabel(cents: Cents | null): string {
  return moneyLabel(cents).replace(/^R\$\s/, "");
}

/** Saldo de um período em palavras ("Sobrou R$ 420,00", "Faltou R$ 80,00"). */
export function leftoverLabel(
  balanceCents: number | null,
  formatCents: (cents: number) => string = moneyLabel,
): string {
  if (balanceCents === null) return `Sobrou ${EMPTY_LABEL}`;
  return `${balanceCents < 0 ? "Faltou" : "Sobrou"} ${formatCents(Math.abs(balanceCents))}`;
}

/** Decimal em texto ("350.79") de uma moeda como texto de tela; inválido ou ausente: "—". */
export function decimalMoneyLabel(decimal: string | null, currency: string): string {
  if (decimal === null || !/^-?\d+(\.\d+)?$/.test(decimal)) return EMPTY_LABEL;
  return moneyLabel(Math.round(Number(decimal) * 100), currency);
}

/** Texto com o sinal do valor na frente ("+12%", "−R$ 10,00"); zero fica sem sinal. */
export function withSign(value: number, unsignedText: string): string {
  if (value === 0) return unsignedText;
  return `${value > 0 ? "+" : "−"}${unsignedText}`;
}

/** Centavos arredondados para a unidade da moeda (sem `-0`), como os gráficos somam. */
export function roundToWholeUnits(cents: number): Cents {
  return Math.round(cents / 100) * 100 || 0;
}

/** Valor em milhões, com casas fixas ("R$ 1,74 mi"). */
export function millionsLabel(cents: number, digits = 2): string {
  return `${unitsLabel(cents / ONE_MILLION_CENTS, digits)} mi`;
}

/** Valor em milhares inteiros ("R$ 46 mil"). */
export function thousandsLabel(cents: number): string {
  return `${unitsLabel(cents / 100_000, 0)} mil`;
}

/** Valor grande na forma mais curta ("R$ 500 mil", "R$ 1,29 mi"). */
export function compactMoneyLabel(cents: number, digits = 2): string {
  return cents >= ONE_MILLION_CENTS ? millionsLabel(cents, digits) : thousandsLabel(cents);
}

/** Valor grande por extenso ("R$ 3,0 milhões", "R$ 1,5 milhão", "R$ 800 mil"). */
export function spelledMoneyLabel(cents: number): string {
  if (cents < ONE_MILLION_CENTS) return thousandsLabel(cents);
  const unit = cents < 2 * ONE_MILLION_CENTS ? "milhão" : "milhões";
  return `${unitsLabel(cents / ONE_MILLION_CENTS, 1)} ${unit}`;
}

function unitsLabel(value: number, digits: number): string {
  const number = value.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `R$${NON_BREAKING_SPACE}${number}`;
}

/** "R$ 1.310/mês"; "—" sem valor. */
export function perMonthLabel(cents: number | null): string {
  return cents === null ? wholeMoneyLabel(null) : `${wholeMoneyLabel(cents)}/mês`;
}
