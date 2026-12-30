import { EMPTY_LABEL, withSign } from "./money";

const oneDecimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const twoDecimals = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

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
