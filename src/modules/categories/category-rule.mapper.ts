import type { CategoryRuleForMatch } from "@/shared/categories";
import type { CategoryRule } from "@/shared/schemas";
import type { CategoryRuleRow } from "./category-rules.repository";

export function toRuleForMatch(row: CategoryRuleRow): CategoryRuleForMatch {
  return {
    id: row.id,
    categoryId: row.categoryId,
    matchType: row.matchType as CategoryRuleForMatch["matchType"],
    pattern: row.pattern,
    accountId: row.accountId,
    minAmountCents: row.minAmountCents,
    maxAmountCents: row.maxAmountCents,
  };
}

export function toCategoryRule(row: CategoryRuleRow): CategoryRule {
  return {
    ...toRuleForMatch(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
