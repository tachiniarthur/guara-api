import { addMonthsToDayKey } from "@/shared/dates";
import {
  emphasizedText,
  monthName,
  moneyValue,
  numberLabel,
  plainText,
  shortMonthName,
  wholeMoneyLabel,
} from "@/shared/format";
import type { CompositionSection, TextPart } from "@/shared/schemas";
import type { SimulatorContext } from "./simulator-context";
import type { PlanPoint } from "./simulator-math";

/** Mês `offset` meses depois do primeiro depósito, como dia 1º ("2028-04-01"). */
export function planMonth(context: SimulatorContext, offset: number): string {
  return addMonthsToDayKey(context.firstMonth, offset);
}

/** "abr/28". */
export function shortMonthYearLabel(month: string): string {
  return `${shortMonthName(month)}/${month.slice(2, 4)}`;
}

/** "abril de 2028". */
export function longMonthYearLabel(month: string): string {
  return `${monthName(month)} de ${month.slice(0, 4)}`;
}

/** "R$ 1.310/mês"; "—" sem valor. */
export function perMonthLabel(cents: number | null): string {
  return cents === null ? wholeMoneyLabel(null) : `${wholeMoneyLabel(cents)}/mês`;
}

/** Nome do último mês fechado; sem lançamentos, "o último mês". */
export function lastMonthLabel(context: SimulatorContext): string {
  return context.lastClosedMonth ? monthName(context.lastClosedMonth) : "o último mês";
}

/** "Acima da inflação · perfil Moderado". */
export function realReturnHint(context: SimulatorContext): string {
  return `Acima da inflação · perfil ${context.profileLabel}`;
}

export function toChartPoints(points: PlanPoint[], labelOf: (point: PlanPoint) => string) {
  return points.map((point) => ({
    label: labelOf(point),
    projected: moneyValue(point.projectedCents),
    deposited: moneyValue(point.depositedCents),
  }));
}

type Slice = Pick<CompositionSection["slices"][number], "id" | "label" | "amount">;

/** Põe em cada parte a fatia dela no total: exata para o desenho, inteira no texto. */
export function toSlices(slices: Slice[]): CompositionSection["slices"] {
  const total = slices.reduce((sum, slice) => sum + (slice.amount.cents ?? 0), 0);
  return slices.map((slice) => {
    const share = total > 0 ? ((slice.amount.cents ?? 0) / total) * 100 : 0;
    return { ...slice, share: { value: share, formatted: `${numberLabel(Math.round(share))}%` } };
  });
}

/** Frase com destaques: o que vem em `${...}` fica enfatizado. */
export function sentence(strings: TemplateStringsArray, ...highlights: string[]): TextPart[] {
  return strings.flatMap((text, index) => {
    const highlight = highlights[index];
    return [
      ...(text ? [plainText(text)] : []),
      ...(highlight === undefined ? [] : [emphasizedText(highlight)]),
    ];
  });
}
