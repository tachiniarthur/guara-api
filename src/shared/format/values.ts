import { type Cents } from "../money";
import { moneyLabel, wholeMoneyLabel } from "./money";
import { percentLabel } from "./percent";

/** Centavos com o texto pronto ("R$ 1.234,56"). */
export function moneyValue(cents: Cents | null, currency = "BRL") {
  return { cents, formatted: moneyLabel(cents, currency) };
}

/** Centavos com o texto sem os centavos ("R$ 1.235"). */
export function wholeMoneyValue(cents: Cents | null) {
  return { cents, formatted: wholeMoneyLabel(cents) };
}

/** Pontos percentuais com o texto pronto ("12,5%"). */
export function percentValue(value: number | null) {
  return { value, formatted: percentLabel(value) };
}
