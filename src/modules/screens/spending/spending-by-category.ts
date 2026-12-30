import { countLabel, moneyValue, wholeMoneyValue } from "@/shared/format";
import type { SpendingByCategory, SpendingSummaryResponse } from "@/shared/schemas";

/** Categorias mostradas uma a uma; o resto vira "outras". */
const TOP_CATEGORIES = 5;

/** As categorias em que mais se gastou e a soma do resto (com os sem categoria). */
export function toSpendingByCategory(summary: SpendingSummaryResponse): SpendingByCategory {
  // A análise do mês já vem da que mais gastou para a que menos.
  const { categories } = summary;
  const top = categories.flatMap((item) =>
    item.categoryId === null ? [] : [{ ...item, categoryId: item.categoryId }],
  );
  const shown = top.slice(0, TOP_CATEGORIES);
  const shownIds = new Set<string | null>(shown.map((item) => item.categoryId));
  const totalCents = sumSpent(categories);
  const otherCents = sumSpent(categories.filter((item) => !shownIds.has(item.categoryId)));
  return {
    total: wholeMoneyValue(summary.spentCents),
    items: shown.map((item) => ({
      categoryId: item.categoryId,
      name: item.name,
      countLabel: countLabel(item.count, "lançamento", "lançamentos"),
      sharePct: Math.round(Number(item.sharePct ?? 0)),
      spent: moneyValue(item.spentCents),
    })),
    other: {
      sharePct: totalCents > 0 ? Math.round((otherCents / totalCents) * 100) : 0,
      spent: moneyValue(otherCents),
    },
  };
}

function sumSpent(items: ReadonlyArray<{ spentCents: number }>): number {
  return items.reduce((sum, item) => sum + item.spentCents, 0);
}
