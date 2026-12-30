import { type Cents, formatMoney } from "../money";

/** Travessão mostrado quando não há valor. */
export const EMPTY_LABEL = "—";

/** Espaço que não quebra a linha entre o símbolo da moeda e o número. */
const NON_BREAKING_SPACE = "\u00a0";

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
