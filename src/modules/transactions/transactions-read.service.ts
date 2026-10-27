import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanLimitsService } from "@/common/plans";
import { Database } from "@/infra/database";
import { CategoriesService } from "@/modules/categories/categories.service";
import { CategoryRulesService } from "@/modules/categories/category-rules.service";
import type {
  CategoryRule,
  Transaction,
  TransactionListQuery,
  TransactionListResponse,
  UpdateTransactionRequest,
  UpdateTransactionResponse,
} from "@/shared/schemas";
import { type TransactionItem, TransactionsService } from "./transactions.service";

const UNCATEGORIZED = "uncategorized";

const invalid = (path: string, message: string) =>
  AppException.validation(message, [{ path, code: "custom", message }]);

const notFound = () => AppException.notFound("Não encontramos esse lançamento.");

function toTransaction(item: TransactionItem): Transaction {
  return {
    id: item.id,
    accountId: item.accountId,
    occurredOn: item.occurredOn,
    occurredAt: item.occurredAt,
    amountCents: item.amountCents,
    direction: item.direction,
    kind: item.kind,
    description: item.description,
    merchantName: item.merchantName,
    categoryId: item.categoryId,
    categorySource: item.categorySource,
    note: item.note,
  };
}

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
      throw invalid("from", "O início vem depois do fim do período.");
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

  async get(userId: string, id: string): Promise<Transaction> {
    return toTransaction(await this.require(userId, id));
  }

  async update(
    userId: string,
    id: string,
    body: UpdateTransactionRequest,
  ): Promise<UpdateTransactionResponse> {
    if (body.categoryId === UNCATEGORIZED) {
      throw invalid("categoryId", "Para deixar sem categoria, mande null.");
    }
    // Categoria desconhecida é 422 (a mesma checagem do filtro).
    if (typeof body.categoryId === "string") await this.categoryFilter(userId, body.categoryId);
    const item = await this.database.withUser(userId, async (tx) => {
      const [current] = await this.transactions.byIds(tx, userId, [id]);
      if (!current) throw notFound();
      if (body.categoryId !== undefined) {
        await this.transactions.setCategory(tx, userId, [id], body.categoryId, "manual");
      }
      if (body.note !== undefined) {
        await this.transactions.setNote(tx, userId, id, body.note ? body.note : null);
      }
      const [updated] = await this.transactions.byIds(tx, userId, [id]);
      return updated!;
    });

    let rule: CategoryRule | null = null;
    let reapplyQueued = false;
    if (body.applyToFuture && typeof body.categoryId === "string") {
      if (!item.merchantName) {
        throw invalid(
          "applyToFuture",
          "Esse lançamento não tem um estabelecimento reconhecido para aplicar aos próximos.",
        );
      }
      rule = await this.rules.upsertMerchantRule(userId, item.merchantName, body.categoryId);
      if (body.applyToPast) {
        await this.rules.apply(userId, rule.id);
        reapplyQueued = true;
      }
    }
    return { transaction: toTransaction(item), rule, reapplyQueued };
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
    throw invalid("categoryId", "Categoria desconhecida.");
  }

  private async require(userId: string, id: string): Promise<TransactionItem> {
    const [item] = await this.database.withUser(userId, (tx) =>
      this.transactions.byIds(tx, userId, [id]),
    );
    if (!item) throw notFound();
    return item;
  }
}
