import { dec, toPercentString } from "../finance";

/** Gasto somado de uma categoria ou subcategoria. */
export interface CategorySpending {
  /** `null` = lançamentos sem categoria (grupo próprio). */
  categoryId: string | null;
  /** Gasto líquido (débitos menos estornos), pela regra de `spendingEffect`. */
  spentCents: number;
  /** Lançamentos que contam como gasto. */
  count: number;
}

export interface CategoryTotal {
  /** Categoria de cima (subcategoria somada na mãe); `null` = sem categoria. */
  categoryId: string | null;
  spentCents: number;
  count: number;
  /** Subcategorias com gasto, do maior ao menor. */
  subcategories: Array<{ categoryId: string; spentCents: number }>;
}

/**
 * Gasto por categoria de cima: cada soma entra na categoria mãe (`parentOf`), e a subcategoria
 * fica no detalhe. Do maior para o menor; categorias com gasto líquido zero ou negativo ficam de
 * fora.
 */
export function totalsByCategory(
  sums: readonly CategorySpending[],
  parentOf: ReadonlyMap<string, string | null>,
): CategoryTotal[] {
  const totals = new Map<string | null, CategoryTotal>();
  for (const { categoryId, spentCents, count } of sums) {
    const parent = categoryId && (parentOf.get(categoryId) ?? null);
    const top = parent ?? categoryId;
    const total = totals.get(top) ?? {
      categoryId: top,
      spentCents: 0,
      count: 0,
      subcategories: [],
    };
    total.spentCents += spentCents;
    total.count += count;
    if (parent && categoryId) total.subcategories.push({ categoryId, spentCents });
    totals.set(top, total);
  }
  return [...totals.values()]
    .filter((total) => total.spentCents > 0)
    .map((total) => ({
      ...total,
      subcategories: total.subcategories
        .filter((sub) => sub.spentCents > 0)
        .sort((a, b) => b.spentCents - a.spentCents),
    }))
    .sort((a, b) => b.spentCents - a.spentCents);
}

/** Parte do total em porcentagem ("12.34"); `null` com total zero ou negativo. */
export function shareOf(part: number, total: number): string | null {
  return total > 0 ? toPercentString(dec(part).dividedBy(total)) : null;
}

/** Variação contra a média em porcentagem ("-8.50"); `null` sem média ou com média zero. */
export function changeVsAverage(current: number, average: number | null): string | null {
  if (average === null || average <= 0) return null;
  return toPercentString(dec(current).minus(average).dividedBy(average));
}

/** Gasto num estabelecimento. */
export interface MerchantTotal {
  merchantKey: string;
  merchantName: string;
  spentCents: number;
  count: number;
}
