import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import { type CategoryRuleForMatch, decideCategory, sortRules } from "@/shared/categories";
import { CategoriesRepository } from "./categories.repository";
import { CategoryRulesRepository } from "./category-rules.repository";

/**
 * De onde veio a categoria que o `categorize` escolheu. `manual` (escolha do usuário num
 * lançamento) não sai daqui: quem grava é a correção do lançamento, e regra nenhuma a sobrescreve.
 */
export type CategorySource = "rule" | "provider" | "keyword";

/** Um lançamento a categorizar, com o que o sync já sabe dele. */
export interface CategorizeItem {
  /** Identificador do item na chamada (ex.: id do lançamento), devolvido no resultado. */
  key: string;
  description: string;
  /** Estabelecimento normalizado, quando o sync conseguiu extrair. */
  merchantKey: string | null;
  /** Categoria que o provedor (Malvo) mandou, como veio. */
  providerCategory: string | null;
  accountId: string | null;
  /** Sempre positivo. */
  amountCents: number;
  direction: "debit" | "credit";
}

export interface CategorizeResult {
  key: string;
  /** `null`: sem categoria (nunca "Outros" por chute). */
  categoryId: string | null;
  source: CategorySource | null;
}

/**
 * Contrato C2: categoriza lançamentos. Ordem de decisão (primeira que acertar vence): regra do
 * usuário > categoria do provedor > palavra-chave > `null` (`shared/categories`).
 *
 * Recebe o executor de quem chama (`withUser()` no HTTP, `ServiceDatabase` no worker do sync),
 * como `BelongingsTotals.of`, para rodar dentro da transação do sync. Lê as regras e a lista de
 * categorias uma vez por chamada: mande os lançamentos em lote.
 */
@Injectable()
export class CategorizationService {
  constructor(
    private readonly rules: CategoryRulesRepository,
    private readonly categories: CategoriesRepository,
  ) {}

  async categorize(
    db: DbExecutor,
    userId: string,
    items: CategorizeItem[],
  ): Promise<CategorizeResult[]> {
    if (items.length === 0) return [];
    const [rows, known] = [await this.rules.list(db, userId), await this.categories.ids(db)];
    const rules = sortRules(
      rows.map((row): CategoryRuleForMatch => ({
        id: row.id,
        categoryId: row.categoryId,
        matchType: row.matchType as CategoryRuleForMatch["matchType"],
        pattern: row.pattern,
        accountId: row.accountId,
        minAmountCents: row.minAmountCents,
        maxAmountCents: row.maxAmountCents,
      })),
    );
    return items.map((item) => {
      const decision = decideCategory(item, rules, known);
      return {
        key: item.key,
        categoryId: decision?.categoryId ?? null,
        source: decision?.source ?? null,
      };
    });
  }
}
