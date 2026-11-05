import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database, type DbExecutor } from "@/infra/database";
import { AccountsService } from "@/modules/accounts/accounts.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import {
  type TransactionItem,
  type TransactionListFilter,
  TransactionsService,
} from "@/modules/transactions/transactions.service";
import { addDaysToDayKey, addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import type {
  Category,
  SpendingCategoryQuery,
  SpendingCategoryResponse,
  SpendingDailyResponse,
  SpendingMonthlyResponse,
  SpendingSummaryResponse,
  SpendingTransaction,
} from "@/shared/schemas";
import {
  type TransactionDirection,
  changeVsAverage,
  incomeEffect,
  shareOf,
  spendingEffect,
  topMerchants,
  totalsByCategory,
} from "@/shared/spending";

/** Estabelecimentos no ranking do mês. PROVISÓRIO. */
export const TOP_MERCHANTS = 5;
/** Meses anteriores na média de comparação. PROVISÓRIO. */
export const AVERAGE_MONTHS = 3;
/** Janela padrão da busca de lançamentos (sem `from`). PROVISÓRIO. */
export const SEARCH_DEFAULT_DAYS = 90;
const UNCATEGORIZED = "uncategorized";
const UNCATEGORIZED_NAME = "Sem categoria";

interface CategoryNames {
  nameOf: Map<string, string>;
  parentOf: Map<string, string | null>;
  childrenOf: Map<string, string[]>;
}

function categoryNames(tree: Category[]): CategoryNames {
  const nameOf = new Map<string, string>();
  const parentOf = new Map<string, string | null>();
  const childrenOf = new Map<string, string[]>();
  for (const category of tree) {
    nameOf.set(category.id, category.name);
    parentOf.set(category.id, null);
    childrenOf.set(
      category.id,
      category.subcategories.map((sub) => sub.id),
    );
    for (const sub of category.subcategories) {
      nameOf.set(sub.id, sub.name);
      parentOf.set(sub.id, category.id);
    }
  }
  return { nameOf, parentOf, childrenOf };
}

/** Primeiro e último dia do mês, cortado em hoje. */
function monthRange(month: string, today: string): { from: string; to: string } {
  const from = `${month}-01`;
  const last = addDaysToDayKey(addMonthsToDayKey(from, 1), -1);
  return { from, to: last < today ? last : today };
}

function toSpendingTransaction(item: TransactionItem): SpendingTransaction {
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
  };
}

export interface TransactionSearch {
  /** Dias de São Paulo, inclusive. Padrão: os últimos 90 dias até hoje. */
  from?: string;
  to?: string;
  /** Categoria (com as subcategorias, se for de cima) ou `uncategorized`. */
  categoryId?: string;
  /** Trecho da descrição ou do nome do estabelecimento. */
  text?: string;
  direction?: TransactionDirection;
  limit: number;
}

export interface TransactionSearchResult {
  hasAccounts: boolean;
  from: string;
  to: string;
  transactions: Array<SpendingTransaction & { categoryName: string | null }>;
  /** Há mais lançamentos além do limite. */
  hasMore: boolean;
}

/**
 * Análises de gastos (E06): para onde foi o dinheiro no mês e ao longo do tempo. Lê só pelos
 * services do C1; a regra de gasto e receita é a de `shared/spending`. Sem nenhuma conta
 * conectada, os totais são `null` (não zero). Exportado para o painel, as tools do Tamanduá
 * (E12) e o simulador com gastos (E16).
 */
@Injectable()
export class InsightsService {
  constructor(
    private readonly database: Database,
    private readonly transactions: TransactionsService,
    private readonly accounts: AccountsService,
    private readonly categories: CategoriesService,
  ) {}

  async spending(
    userId: string,
    month: string | undefined,
    now = new Date(),
  ): Promise<SpendingSummaryResponse> {
    const today = dayKeyInSaoPaulo(now);
    const target = this.validMonth(month, today);
    const names = categoryNames((await this.categories.list(userId)).data);
    return this.database.withUser(userId, async (tx) => {
      if (!(await this.accounts.balances(tx, userId))) {
        return {
          month: target,
          hasAccounts: false,
          spentCents: null,
          incomeCents: null,
          balanceCents: null,
          categories: [],
          topMerchants: [],
        };
      }
      const range = monthRange(target, today);
      const items = await this.allItems(tx, userId, range);
      const previousFrom = addMonthsToDayKey(range.from, -AVERAGE_MONTHS);
      const previous = await this.allItems(tx, userId, {
        from: previousFrom,
        to: addDaysToDayKey(range.from, -1),
      });
      // Média só com os 3 meses anteriores completos com algum lançamento.
      const months = new Set(previous.map((item) => item.occurredOn.slice(0, 7)));
      const hasHistory = Array.from({ length: AVERAGE_MONTHS }, (_, index) =>
        addMonthsToDayKey(previousFrom, index).slice(0, 7),
      ).every((key) => months.has(key));
      const averages = new Map(
        hasHistory
          ? totalsByCategory(previous, names.parentOf).map((total) => [
              total.categoryId,
              Math.round(total.spentCents / AVERAGE_MONTHS),
            ])
          : [],
      );

      const spent = items.reduce((total, item) => total + spendingEffect(item), 0);
      const income = items.reduce((total, item) => total + incomeEffect(item), 0);
      return {
        month: target,
        hasAccounts: true,
        spentCents: spent,
        incomeCents: income,
        balanceCents: income - spent,
        categories: totalsByCategory(items, names.parentOf).map((total) => {
          const average = hasHistory ? (averages.get(total.categoryId) ?? 0) : null;
          return {
            categoryId: total.categoryId,
            name: total.categoryId
              ? (names.nameOf.get(total.categoryId) ?? total.categoryId)
              : UNCATEGORIZED_NAME,
            spentCents: total.spentCents,
            count: total.count,
            sharePct: shareOf(total.spentCents, spent),
            averageCents: average,
            changePct: changeVsAverage(total.spentCents, average),
            subcategories: total.subcategories.map((sub) => ({
              categoryId: sub.categoryId,
              name: names.nameOf.get(sub.categoryId) ?? sub.categoryId,
              spentCents: sub.spentCents,
            })),
          };
        }),
        topMerchants: topMerchants(items, TOP_MERCHANTS),
      };
    });
  }

  async monthly(
    userId: string,
    months: number,
    now = new Date(),
  ): Promise<SpendingMonthlyResponse> {
    return this.database.withUser(userId, async (tx) => {
      const totals = await this.transactions.monthlyTotals(tx, userId, { months, now });
      if (!(await this.accounts.balances(tx, userId))) {
        return {
          hasAccounts: false,
          months: totals.map((row) => ({
            month: row.month,
            spentCents: null,
            incomeCents: null,
            balanceCents: null,
          })),
        };
      }
      return {
        hasAccounts: true,
        months: totals.map((row) => ({
          month: row.month,
          spentCents: row.spentCents,
          incomeCents: row.incomeCents,
          balanceCents: row.incomeCents - row.spentCents,
        })),
      };
    });
  }

  /** Entradas e saídas de cada dia do mês (do dia 1 até hoje, ou o mês inteiro se fechado). */
  async daily(userId: string, month?: string, now = new Date()): Promise<SpendingDailyResponse> {
    const today = dayKeyInSaoPaulo(now);
    const target = this.validMonth(month, today);
    const range = monthRange(target, today);
    const daysInMonth = Number(addDaysToDayKey(addMonthsToDayKey(range.from, 1), -1).slice(8));
    const throughDay = Number(range.to.slice(8));
    return this.database.withUser(userId, async (tx) => {
      if (!(await this.accounts.balances(tx, userId))) {
        return { hasAccounts: false, month: target, daysInMonth, throughDay, days: [] };
      }
      const days = Array.from({ length: throughDay }, (_, index) => ({
        day: index + 1,
        incomeCents: 0,
        spentCents: 0,
      }));
      for (const item of await this.allItems(tx, userId, range)) {
        const entry = days[Number(item.occurredOn.slice(8)) - 1];
        if (!entry) continue;
        entry.incomeCents += incomeEffect(item);
        entry.spentCents += spendingEffect(item);
      }
      return { hasAccounts: true, month: target, daysInMonth, throughDay, days };
    });
  }

  async category(
    userId: string,
    id: string,
    query: SpendingCategoryQuery,
    now = new Date(),
  ): Promise<SpendingCategoryResponse> {
    const today = dayKeyInSaoPaulo(now);
    const target = this.validMonth(query.month, today);
    const names = categoryNames((await this.categories.list(userId)).data);
    const categoryId = id === UNCATEGORIZED ? null : id;
    if (categoryId !== null && !names.nameOf.has(categoryId)) {
      throw AppException.notFound("Não encontramos essa categoria.");
    }
    const categoryIds =
      categoryId === null ? [null] : [categoryId, ...(names.childrenOf.get(categoryId) ?? [])];
    const name = categoryId ? names.nameOf.get(categoryId)! : UNCATEGORIZED_NAME;
    const range = monthRange(target, today);

    return this.database.withUser(userId, async (tx) => {
      if (!(await this.accounts.balances(tx, userId))) {
        return {
          categoryId,
          name,
          month: target,
          spentCents: null,
          transactions: { data: [], nextCursor: null },
        };
      }
      const all = await this.allItems(tx, userId, { ...range, categoryIds });
      const page = await this.transactions.list(tx, userId, {
        ...range,
        categoryIds,
        cursor: query.cursor,
        limit: query.limit,
      });
      return {
        categoryId,
        name,
        month: target,
        spentCents: all.reduce((total, item) => total + spendingEffect(item), 0),
        transactions: { data: page.data.map(toSpendingTransaction), nextCursor: page.nextCursor },
      };
    });
  }

  /**
   * Busca de lançamentos para as tools dos assistentes (E12): período, categoria (com as
   * subcategorias), texto e sentido, do mais recente ao mais antigo.
   */
  async search(
    userId: string,
    filter: TransactionSearch,
    now = new Date(),
  ): Promise<TransactionSearchResult> {
    const today = dayKeyInSaoPaulo(now);
    const to = filter.to && filter.to < today ? filter.to : today;
    const from = filter.from ?? addDaysToDayKey(to, -SEARCH_DEFAULT_DAYS);
    if (from > to) {
      const message = "O início do período vem depois do fim.";
      throw AppException.validation(message, [{ path: "from", code: "custom", message }]);
    }
    const names = categoryNames((await this.categories.list(userId)).data);
    let categoryIds: Array<string | null> | undefined;
    if (filter.categoryId === UNCATEGORIZED) categoryIds = [null];
    else if (filter.categoryId !== undefined) {
      if (!names.nameOf.has(filter.categoryId)) {
        throw AppException.notFound("Não encontramos essa categoria.");
      }
      categoryIds = [filter.categoryId, ...(names.childrenOf.get(filter.categoryId) ?? [])];
    }
    return this.database.withUser(userId, async (tx) => {
      if (!(await this.accounts.balances(tx, userId))) {
        return { hasAccounts: false, from, to, transactions: [], hasMore: false };
      }
      const page = await this.transactions.list(tx, userId, {
        from,
        to,
        categoryIds,
        search: filter.text,
        directions: filter.direction ? [filter.direction] : undefined,
        limit: filter.limit,
      });
      return {
        hasAccounts: true,
        from,
        to,
        transactions: page.data.map((item) => ({
          ...toSpendingTransaction(item),
          categoryName: item.categoryId ? (names.nameOf.get(item.categoryId) ?? null) : null,
        })),
        hasMore: page.nextCursor !== null,
      };
    });
  }

  /** Mês pedido (padrão: o atual); mês futuro é 422. */
  private validMonth(month: string | undefined, today: string): string {
    const target = month ?? today.slice(0, 7);
    if (target > today.slice(0, 7)) {
      const message = "Esse mês ainda não começou.";
      throw AppException.validation(message, [{ path: "month", code: "custom", message }]);
    }
    return target;
  }

  /** Todos os lançamentos do filtro (páginas de 500). */
  private async allItems(
    tx: DbExecutor,
    userId: string,
    filter: Omit<TransactionListFilter, "cursor" | "limit">,
  ): Promise<TransactionItem[]> {
    const items: TransactionItem[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.transactions.list(tx, userId, { ...filter, cursor, limit: 500 });
      items.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return items;
  }
}
