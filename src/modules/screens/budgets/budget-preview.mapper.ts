import type { MonthSpending } from "@/modules/insights/insights.service";
import { BUDGET_WARNING_BANDS, budgetStatus, usedPct } from "@/shared/budgets";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import {
  EMPTY_LABEL,
  joinWithAnd,
  monthName,
  shortMonthName,
  wholeMoneyLabel,
  wholeMoneyValue,
} from "@/shared/format";
import type { BudgetPreviewScreenResponse } from "@/shared/schemas";
import { numberOnly, toBudgetMarks } from "./budget-progress";
import { spentIn } from "./budgets-screen.mapper";
import { closedMonthsAverage } from "./category-average";

export interface BudgetPreviewSources {
  category: { id: string; name: string };
  /** `null` enquanto a pessoa não digitou o valor. */
  limitCents: number | null;
  /** Os meses que o plano mostra, do mais antigo ao atual. */
  months: MonthSpending[];
}

type PreviewHistory = BudgetPreviewScreenResponse["history"];
type PreviewMonth = PreviewHistory["months"][number];

export function toBudgetPreviewScreen(
  { category, limitCents, months }: BudgetPreviewSources,
  now: Date,
): BudgetPreviewScreenResponse {
  const rows = months.map((month, index): PreviewMonth => {
    const spentCents = spentIn(month, category.id);
    const isCurrent = index === months.length - 1;
    return {
      month: month.month,
      label: `${shortMonthName(month.month)}${isCurrent ? "*" : ""}`,
      spentCents,
      spentLabel: numberOnly(spentCents),
      isOverLimit: limitCents !== null && spentCents > limitCents,
      isCurrent,
    };
  });
  const average = closedMonthsAverage(months, category.id);
  const isSingleMonth = average?.monthCount === 1;
  const averagePeriod = isSingleMonth ? "último mês" : `últimos ${average?.monthCount} meses`;
  const averageLabel = average && wholeMoneyLabel(average.cents);
  return {
    averageHint:
      average && `Sua média ${isSingleMonth ? "no" : "nos"} ${averagePeriod}: ${averageLabel}`,
    progress: limitCents === null ? null : toProgress(rows.at(-1)?.spentCents ?? 0, limitCents),
    history: {
      title: `${category.name} ${rows.length === 1 ? "neste mês" : `nos últimos ${rows.length} meses`}`,
      note: limitCents === null ? null : toOverLimitNote(rows, limitCents),
      footnote: `*${monthName(dayKeyInSaoPaulo(now))} até o dia ${Number(dayKeyInSaoPaulo(now).slice(8))}`,
      description: describeHistory(category.name, rows),
      averageCents: average?.cents ?? null,
      limitCents,
      months: rows,
      average: {
        label: average ? `Média ${isSingleMonth ? "do" : "dos"} ${averagePeriod}` : "Média mensal",
        value: averageLabel ?? EMPTY_LABEL,
      },
      largest: { label: "Maior mês", value: largestLabel(rows) },
      overLimit: {
        label: "Meses acima do teto",
        value:
          limitCents === null
            ? EMPTY_LABEL
            : `${rows.filter((row) => row.isOverLimit).length} de ${rows.length}`,
      },
    },
  };
}

function toProgress(
  spentCents: number,
  limitCents: number,
): NonNullable<BudgetPreviewScreenResponse["progress"]> {
  const percent = Number(usedPct(spentCents, limitCents));
  const marks = toBudgetMarks(limitCents);
  const moments = marks.map(({ percent: band, amount }) =>
    band === BUDGET_WARNING_BANDS.at(-1)
      ? `ao bater o teto de ${amount.formatted}`
      : `em ${amount.formatted}`,
  );
  return {
    spent: wholeMoneyValue(spentCents),
    limit: wholeMoneyValue(limitCents),
    usedPct: percent,
    usedPctLabel: `${Math.round(percent)}%`,
    status: budgetStatus(spentCents, limitCents),
    marks,
    note: `Você recebe ${moments.length} avisos: ${joinWithAnd(moments)}. Cada um chega uma única vez por mês.`,
  };
}

/** "Com o teto de R$ 1.000, só julho teria passado do limite." */
function toOverLimitNote(rows: readonly PreviewMonth[], limitCents: number): string {
  const over = rows.filter((row) => row.isOverLimit).map((row) => monthName(row.month));
  const result =
    over.length === 0
      ? "nenhum mês teria passado"
      : over.length === 1
        ? `só ${over[0]} teria passado`
        : `${joinWithAnd(over)} teriam passado`;
  return `Com o teto de ${wholeMoneyLabel(limitCents)}, ${result} do limite.`;
}

/** "R$ 1.020 em julho". */
function largestLabel(rows: readonly PreviewMonth[]): string {
  const largest = rows.reduce<PreviewMonth | null>(
    (best, row) => (best === null || row.spentCents > best.spentCents ? row : best),
    null,
  );
  if (!largest || largest.spentCents === 0) return EMPTY_LABEL;
  return `${wholeMoneyLabel(largest.spentCents)} em ${monthName(largest.month)}`;
}

function describeHistory(categoryName: string, rows: readonly PreviewMonth[]): string {
  const months = rows.map(
    (row) =>
      `${monthName(row.month)}${row.isCurrent ? " até agora" : ""} ${wholeMoneyLabel(row.spentCents)}`,
  );
  return `${categoryName} por mês: ${months.join(", ")}`;
}
