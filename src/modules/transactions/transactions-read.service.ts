import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanLimitsService } from "@/common/plans";
import { Database, type DbExecutor } from "@/infra/database";
import { CategoriesService } from "@/modules/categories/categories.service";
import { CategoryRulesService } from "@/modules/categories/category-rules.service";
import { UNCATEGORIZED_NAME, categoryNames } from "@/shared/categories";
import type {
  CategoryRule,
  Transaction,
  TransactionListQuery,
  TransactionListResponse,
  UpdateTransactionRequest,
  UpdateTransactionResponse,
} from "@/shared/schemas";
import {
  CASH_FLOW_KINDS,
  type TransactionDirection,
  type TransactionKind,
} from "@/shared/spending";
import { toTransaction } from "./transaction-view";
import { type TransactionItem, TransactionsService } from "./transactions.service";

const UNCATEGORIZED = "uncategorized";

export interface TransactionSearch {
  text?: string;
  /** Dias de São Paulo, inclusive. */
  from: string;
  to: string;
  accountIds?: string[];
  ids?: string[];
  kinds?: readonly TransactionKind[];
  direction?: TransactionDirection;
  cursor?: string;
  limit: number;
}

export interface TransactionSearchPage extends TransactionListResponse {
  netCentsByDay: Map<string, number>;
}

export interface CashFlowHighlights {
  count: number;
  /** Do maior ao menor. */
  largest: Transaction[];
  /** O maior de cada dia, um por sentido. */
  largestByDay: Transaction[];
}

/** Minúsculas e sem acento. */
const normalizeText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

const notFound = () => AppException.notFound("Não encontramos esse lançamento.");

/**
 * Rotas de lançamentos (E04) em cima do contrato C1: listar com filtros e busca, ver um, e
 * corrigir a categoria (escolha à mão, com "aplicar aos próximos" pela regra da E05) e a nota.
 */
@Injectable()
export class TransactionsReadService {
  constructor(
    private readonly database: Database,
    private readonly transactions: TransactionsService,
    private readonly categories: CategoriesService,
    private readonly rules: CategoryRulesService,
    private readonly plans: PlanLimitsService,
  ) {}

  async list(userId: string, query: TransactionListQuery): Promise<TransactionListResponse> {
    if (query.from && query.to && query.from > query.to) {
      throw AppException.invalidField("from", "O início vem depois do fim do período.");
    }
    const [categoryIds, historyStart] = await Promise.all([
      this.categoryFilter(userId, query.categoryId),
      this.plans.historyStart(userId),
    ]);
    // O plano corta o começo do período (Básico: 3 meses; Plus: 12).
    const from =
      historyStart !== null && (!query.from || query.from < historyStart)
        ? historyStart
        : query.from;
    const page = await this.database.withUser(userId, (tx) =>
      this.transactions.list(tx, userId, {
        from,
        to: query.to,
        accountIds: query.accountId ? [query.accountId] : undefined,
        categoryIds,
        directions: query.direction ? [query.direction] : undefined,
        kinds: query.kind ? [query.kind] : undefined,
        search: query.q,
        cursor: query.cursor,
        limit: query.limit,
      }),
    );
    return { data: page.data.map(toTransaction), nextCursor: page.nextCursor };
  }

  /**
   * Busca na lista de lançamentos: o texto vale para a descrição, o estabelecimento e o nome da
   * categoria. Traz também o saldo de cada dia inteiro, que uma página pode cortar no meio.
   */
  async search(userId: string, search: TransactionSearch): Promise<TransactionSearchPage> {
    const { text, from, to, accountIds, ids, kinds, direction, cursor, limit } = search;
    const filter = {
      from,
      to,
      accountIds,
      ids,
      kinds,
      directions: direction ? [direction] : undefined,
      search: text,
      searchCategoryIds: text === undefined ? undefined : await this.categoriesNamed(userId, text),
    };
    return this.database.withUser(userId, async (tx) => {
      const page = await this.transactions.list(tx, userId, { ...filter, cursor, limit });
      return {
        data: page.data.map(toTransaction),
        nextCursor: page.nextCursor,
        netCentsByDay: await this.transactions.netByDay(tx, userId, filter),
      };
    });
  }

  /**
   * Quanto o saldo destas contas mudou em cada dia, com transferências e pagamentos de fatura
   * (`YYYY-MM-DD` → centavos).
   */
  accountsNetByDay(
    userId: string,
    period: { from: string; to: string },
    accountIds: string[],
  ): Promise<Map<string, number>> {
    return this.database.withUser(userId, (tx) =>
      this.transactions.netByDay(tx, userId, { from: period.from, to: period.to, accountIds }),
    );
  }

  /** Os movimentos que mais pesaram no período, sem transferência própria nem fatura. */
  async cashFlowHighlights(
    userId: string,
    period: { from: string; to: string },
    limit: number,
  ): Promise<CashFlowHighlights> {
    const filter = { from: period.from, to: period.to, kinds: CASH_FLOW_KINDS };
    return this.database.withUser(userId, async (tx) => {
      const largest = await this.transactions.largest(tx, userId, { ...filter, limit });
      const largestByDay = await this.transactions.largestByDay(tx, userId, filter);
      return {
        count: await this.transactions.count(tx, userId, filter),
        largest: largest.map(toTransaction),
        largestByDay: largestByDay.map(toTransaction),
      };
    });
  }

  /**
   * Um lançamento da pessoa, de qualquer data: o histórico do plano limita o que se lista e se
   * busca, não o que ela abre por um aviso ou corrige.
   */
  async get(userId: string, id: string): Promise<Transaction> {
    return toTransaction(await this.require(userId, id));
  }

  async update(
    userId: string,
    id: string,
    body: UpdateTransactionRequest,
  ): Promise<UpdateTransactionResponse> {
    if (body.categoryId === UNCATEGORIZED) {
      throw AppException.invalidField("categoryId", "Para deixar sem categoria, mande null.");
    }
    // Categoria desconhecida é 422 (a mesma checagem do filtro).
    if (typeof body.categoryId === "string") await this.categoryFilter(userId, body.categoryId);
    const { item, rule } = await this.database.withUser(userId, async (tx) => {
      const [current] = await this.transactions.byIds(tx, userId, [id]);
      if (!current) throw notFound();
      // A regra vem antes: se ela não puder ser criada, nada da correção fica gravado.
      const createdRule = await this.ruleForNext(tx, userId, current, body);
      if (body.categoryId !== undefined) {
        await this.transactions.setCategory(tx, userId, [id], body.categoryId, "manual");
      }
      if (body.note !== undefined) {
        await this.transactions.setNote(tx, userId, id, body.note || null);
      }
      const [updated] = await this.transactions.byIds(tx, userId, [id]);
      return { item: updated!, rule: createdRule };
    });

    const reapplyQueued = rule !== null && body.applyToPast === true;
    if (reapplyQueued) await this.rules.apply(userId, rule.id);
    return { transaction: toTransaction(item), rule, reapplyQueued };
  }

  /** "Aplicar aos próximos": a regra do estabelecimento; `null` sem esse pedido. */
  private async ruleForNext(
    tx: DbExecutor,
    userId: string,
    item: TransactionItem,
    { applyToFuture, categoryId }: UpdateTransactionRequest,
  ): Promise<CategoryRule | null> {
    if (!applyToFuture || typeof categoryId !== "string") return null;
    if (!item.merchantName) {
      throw AppException.invalidField(
        "applyToFuture",
        "Esse lançamento não tem um estabelecimento reconhecido para aplicar aos próximos.",
      );
    }
    return this.rules.upsertMerchantRule(tx, userId, item.merchantName, categoryId);
  }

  /** Categorias cujo nome contém o texto (`null` = sem categoria). */
  private async categoriesNamed(userId: string, text: string): Promise<Array<string | null>> {
    const { nameOf } = categoryNames((await this.categories.list(userId)).data);
    const term = normalizeText(text);
    const ids: Array<string | null> = [...nameOf]
      .filter(([, name]) => normalizeText(name).includes(term))
      .map(([id]) => id);
    return normalizeText(UNCATEGORIZED_NAME).includes(term) ? [...ids, null] : ids;
  }

  /** Categoria de cima vira ela + subcategorias; `uncategorized`, os sem categoria. */
  private async categoryFilter(
    userId: string,
    categoryId: string | undefined,
  ): Promise<Array<string | null> | undefined> {
    if (categoryId === undefined) return undefined;
    if (categoryId === UNCATEGORIZED) return [null];
    const tree = (await this.categories.list(userId)).data;
    const top = tree.find((category) => category.id === categoryId);
    if (top) return [top.id, ...top.subcategories.map((sub) => sub.id)];
    if (tree.some((category) => category.subcategories.some((sub) => sub.id === categoryId))) {
      return [categoryId];
    }
    throw AppException.invalidField("categoryId", "Categoria desconhecida.");
  }

  private async require(userId: string, id: string): Promise<TransactionItem> {
    const [item] = await this.database.withUser(userId, (tx) =>
      this.transactions.byIds(tx, userId, [id]),
    );
    if (!item) throw notFound();
    return item;
  }
}
