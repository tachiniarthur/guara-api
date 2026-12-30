import { CATEGORY_KEYWORDS, PAYMENT_SERVICE_PHRASES } from "./keywords";
import { containsWords, normalizeText } from "./normalize";
import { PROVIDER_CATEGORY_MAP } from "./provider-map";

/** merchant: estabelecimento igual; description: texto contido na descrição. */
export type CategoryRuleMatchType = "merchant" | "description";

/** Regra do usuário, como a categorização precisa (o padrão já normalizado). */
export interface CategoryRuleForMatch {
  id: string;
  categoryId: string;
  matchType: CategoryRuleMatchType;
  pattern: string;
  accountId: string | null;
  minAmountCents: number | null;
  maxAmountCents: number | null;
}

export interface TransactionForCategory {
  description: string;
  merchantKey: string | null;
  providerCategory: string | null;
  accountId: string | null;
  amountCents: number;
  direction: "debit" | "credit";
}

export type CategoryDecisionSource = "rule" | "provider" | "keyword";

export interface CategoryDecision {
  categoryId: string;
  source: CategoryDecisionSource;
  /** Regra que decidiu, quando `source = rule`. */
  ruleId: string | null;
}

/** Categorias de receita: palavra-chave e provedor só as usam em entrada (`credit`). */
const INCOME_CATEGORIES = new Set(["salary", "other_income"]);
/** Movimentação: vale nos dois sentidos. */
const BOTH_WAYS = new Set(["transfers", "investments"]);

/** A categoria combina com o sentido do lançamento? (só para provedor e palavra-chave) */
function fitsDirection(categoryId: string, direction: "debit" | "credit"): boolean {
  if (BOTH_WAYS.has(categoryId)) return true;
  return INCOME_CATEGORIES.has(categoryId) ? direction === "credit" : direction === "debit";
}

export function ruleMatches(rule: CategoryRuleForMatch, item: TransactionForCategory): boolean {
  if (rule.accountId !== null && rule.accountId !== item.accountId) return false;
  if (rule.minAmountCents !== null && item.amountCents < rule.minAmountCents) return false;
  if (rule.maxAmountCents !== null && item.amountCents > rule.maxAmountCents) return false;
  if (rule.matchType === "merchant") {
    return item.merchantKey !== null && normalizeText(item.merchantKey) === rule.pattern;
  }
  return containsWords(normalizeText(item.description), rule.pattern);
}

/**
 * Ordem das regras quando mais de uma casa: a da conta antes da geral, estabelecimento antes de
 * descrição e o padrão mais longo (mais específico) antes; empate pelo id, para ser estável.
 */
function compareRules(a: CategoryRuleForMatch, b: CategoryRuleForMatch): number {
  const byAccount = Number(b.accountId !== null) - Number(a.accountId !== null);
  if (byAccount !== 0) return byAccount;
  const byType = Number(b.matchType === "merchant") - Number(a.matchType === "merchant");
  if (byType !== 0) return byType;
  const byLength = b.pattern.length - a.pattern.length;
  if (byLength !== 0) return byLength;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Regras na ordem em que são tentadas. */
export function sortRules<T extends CategoryRuleForMatch>(rules: readonly T[]): T[] {
  return [...rules].sort(compareRules);
}

const withoutPaymentServices = (text: string): string =>
  PAYMENT_SERVICE_PHRASES.reduce(
    (rest, phrase) => ` ${rest} `.replaceAll(` ${phrase} `, " ").trim(),
    text,
  );

/**
 * Categoria de um lançamento. A primeira que acertar vence: regra do usuário > categoria do
 * provedor > palavra-chave > `null` (nunca "Outros" por chute). `rules` já ordenadas por
 * `sortRules`; `knownCategories` são os ids que existem (mapa e palavras-chave fora da lista
 * são ignorados).
 */
export function decideCategory(
  item: TransactionForCategory,
  rules: readonly CategoryRuleForMatch[],
  knownCategories: ReadonlySet<string>,
): CategoryDecision | null {
  const rule = rules.find((candidate) => ruleMatches(candidate, item));
  if (rule) return { categoryId: rule.categoryId, source: "rule", ruleId: rule.id };

  if (item.providerCategory) {
    const mapped = PROVIDER_CATEGORY_MAP[normalizeText(item.providerCategory)];
    if (mapped && knownCategories.has(mapped) && fitsDirection(mapped, item.direction)) {
      return { categoryId: mapped, source: "provider", ruleId: null };
    }
  }

  const text = withoutPaymentServices(
    normalizeText(`${item.merchantKey ?? ""} ${item.description}`),
  );
  for (const { phrases, categoryId } of CATEGORY_KEYWORDS) {
    if (!knownCategories.has(categoryId) || !fitsDirection(categoryId, item.direction)) continue;
    if (phrases.some((phrase) => containsWords(text, phrase))) {
      return { categoryId, source: "keyword", ruleId: null };
    }
  }
  return null;
}
