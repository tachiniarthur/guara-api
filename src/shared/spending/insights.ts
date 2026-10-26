import { dec, toPercentString } from "../finance";
import { type TransactionDirection, type TransactionKind, spendingEffect } from "./spending";

/** Lançamento como as análises de gastos precisam. */
export interface TransactionForInsights {
  occurredOn: string;
  amountCents: number;
  direction: TransactionDirection;
  kind: TransactionKind;
  categoryId: string | null;
  merchantKey: string | null;
  merchantName: string | null;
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
 * Gasto por categoria de cima: cada lançamento entra na categoria mãe (`parentOf`), e a
 * subcategoria fica no detalhe. Só lançamentos que contam como gasto (`spendingEffect`).
 * Do maior para o menor; categorias com gasto líquido zero ou negativo ficam de fora.
 */
export function totalsByCategory(
  items: readonly TransactionForInsights[],
  parentOf: ReadonlyMap<string, string | null>,
): CategoryTotal[] {
  const totals = new Map<string | null, CategoryTotal>();
  for (const item of items) {
    const effect = spendingEffect(item);
    if (effect === 0) continue;
    const parent = item.categoryId ? (parentOf.get(item.categoryId) ?? null) : null;
    const top = parent ?? item.categoryId;
    const total = totals.get(top) ?? {
      categoryId: top,
      spentCents: 0,
      count: 0,
      subcategories: [],
    };
    total.spentCents += effect;
    total.count += 1;
    if (parent && item.categoryId) {
      const sub = total.subcategories.find((entry) => entry.categoryId === item.categoryId);
      if (sub) sub.spentCents += effect;
      else total.subcategories.push({ categoryId: item.categoryId, spentCents: effect });
    }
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

export interface MerchantTotal {
  merchantKey: string;
  merchantName: string;
  spentCents: number;
  count: number;
}

/** Maiores estabelecimentos por gasto (só os que têm `merchantKey`), até `limit`. */
export function topMerchants(
  items: readonly TransactionForInsights[],
  limit: number,
): MerchantTotal[] {
  const totals = new Map<string, MerchantTotal>();
  for (const item of items) {
    const effect = spendingEffect(item);
    if (effect === 0 || !item.merchantKey) continue;
    const total = totals.get(item.merchantKey) ?? {
      merchantKey: item.merchantKey,
      merchantName: item.merchantName ?? item.merchantKey,
      spentCents: 0,
      count: 0,
    };
    total.spentCents += effect;
    total.count += 1;
    totals.set(item.merchantKey, total);
  }
  return [...totals.values()]
    .filter((total) => total.spentCents > 0)
    .sort((a, b) => b.spentCents - a.spentCents || a.merchantKey.localeCompare(b.merchantKey))
    .slice(0, limit);
}
