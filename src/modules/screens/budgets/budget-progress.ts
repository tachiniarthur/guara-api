import { BUDGET_WARNING_BANDS } from "@/shared/budgets";
import { EMPTY_LABEL, wholeMoneyLabel, wholeMoneyValue } from "@/shared/format";
import type { BudgetProgress, BudgetSummaryResponse } from "@/shared/schemas";

export type BudgetSummaryItem = BudgetSummaryResponse["items"][number];
/** Teto de uma categoria (o teto total do mês não tem). */
export type CategoryBudgetSummary = BudgetSummaryItem & { budget: { categoryId: string } };

const STATUS_LABEL = {
  ok: "tranquilo",
  attention: "atenção",
  exceeded: "apertado",
} as const;

export function isCategoryBudget(item: BudgetSummaryItem): item is CategoryBudgetSummary {
  return item.budget.categoryId !== null;
}

/** O teto como a barra de progresso mostra, com os avisos de 80% e 100%. */
export function toBudgetProgress(item: CategoryBudgetSummary): BudgetProgress {
  const { id, categoryId, limitCents } = item.budget;
  const usedPct = Number(item.usedPct ?? 0);
  const status = item.status ?? "ok";
  return {
    id,
    categoryId,
    categoryName: item.categoryName ?? EMPTY_LABEL,
    spent: wholeMoneyValue(item.spentCents),
    limit: wholeMoneyValue(limitCents),
    usedPct,
    status,
    statusLabel: `${Math.round(usedPct)}% · ${STATUS_LABEL[status]}`,
    marks: toBudgetMarks(limitCents, item.noticesSent),
  };
}

/** Os avisos de um teto na barra; `noticesSent` são as faixas já avisadas no mês. */
export function toBudgetMarks(
  limitCents: number,
  noticesSent: readonly number[] = [],
): BudgetProgress["marks"] {
  return BUDGET_WARNING_BANDS.map((percent) => {
    const amount = wholeMoneyValue(Math.round((limitCents * percent) / 100));
    const number = numberOnly(amount.cents);
    return {
      percent,
      label: percent === 100 ? `teto ${number}` : number,
      amount,
      isReached: noticesSent.includes(percent),
    };
  });
}

/** O valor sem o símbolo da moeda ("1.000"), para rótulos curtos. */
export function numberOnly(cents: number | null): string {
  return wholeMoneyLabel(cents).replace(/^R\$\s/, "");
}
