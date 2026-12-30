import { EMPTY_LABEL, withSign } from "./money";

const oneDecimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const twoDecimals = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const alwaysOneDecimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const quantityDecimals = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 8 });

/** Pontos percentuais como texto, com até uma casa ("12,5%"); ausente: "—". */
export function percentLabel(value: number | null): string {
  return value === null ? EMPTY_LABEL : `${numberLabel(value)}%`;
}

/** Percentual com sinal ("+12,5%", "−3%"); ausente: "—". */
export function signedPercentLabel(value: number | null): string {
  return value === null ? EMPTY_LABEL : withSign(value, percentLabel(Math.abs(value)));
}

/** Taxa anual, com até duas casas ("10,65% ao ano"). */
export function yearlyRateLabel(percent: number): string {
  return `${twoDecimals.format(percent)}% ao ano`;
}

/** Número com até uma casa decimal, no formato brasileiro ("12,5"). */
export function numberLabel(value: number): string {
  return oneDecimal.format(value);
}

/** Como `signedPercentLabel`, sempre com uma casa, para valores lado a lado ("+12,0%"). */
export function signedFixedPercentLabel(value: number): string {
  return withSign(value, `${alwaysOneDecimal.format(Math.abs(value))}%`);
}

/** Quantidade de um ativo sem zeros sobrando ("10.00000000" vira "10"; "0.5", "0,5"). */
export function quantityLabel(decimal: string): string {
  return quantityDecimals.format(Number(decimal));
}

/** O decimal do banco sem zeros sobrando, para campos de formulário ("0.50000000" vira "0.5"). */
export function trimDecimal(decimal: string): string {
  return decimal.includes(".") ? decimal.replace(/\.?0+$/, "") : decimal;
}
