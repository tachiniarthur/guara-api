import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";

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
 * usuário > categoria do provedor > palavra-chave > `null`.
 *
 * Recebe o executor de quem chama (`withUser()` no HTTP, `ServiceDatabase` no worker do sync),
 * como `BelongingsTotals.of`, para rodar dentro da transação do sync.
 *
 * STUB do contrato: devolve `null` para todos. As regras entram no segundo PR da E05.
 */
@Injectable()
export class CategorizationService {
  categorize(
    _db: DbExecutor,
    _userId: string,
    items: CategorizeItem[],
  ): Promise<CategorizeResult[]> {
    return Promise.resolve(
      items.map((item) => ({ key: item.key, categoryId: null, source: null })),
    );
  }
}
