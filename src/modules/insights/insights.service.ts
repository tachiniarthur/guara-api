import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanLimitsService } from "@/common/plans";
import { Database, type DbExecutor } from "@/infra/database";
import { AccountsService } from "@/modules/accounts/accounts.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import { toSpendingTransaction } from "@/modules/transactions/transaction-view";
import {
  type SpendingTotals,
  type TransactionFilter,
  type TransactionItem,
  TransactionsService,
} from "@/modules/transactions/transactions.service";
import {
  type CategoryNames,
  UNCATEGORIZED_ID,
  UNCATEGORIZED_NAME,
  categoryNames,
  categoryScope,
} from "@/shared/categories";
import {
  addDaysToDayKey,
  addMonthsToDayKey,
  dayKeyInSaoPaulo,
  lastDayOfMonth,
  monthDaysUntil,
} from "@/shared/dates";
import type {
  CursorPage,
  SpendingCategoryQuery,
  SpendingCategoryResponse,
  SpendingDailyResponse,
  SpendingMonthlyResponse,
  SpendingSummaryResponse,
  SpendingTransaction,
} from "@/shared/schemas";
import {
  type CategorySpending,
  type CategoryTotal,
  type MerchantTotal,
  type TransactionDirection,
  changeVsAverage,
  shareOf,
  totalsByCategory,
} from "@/shared/spending";

/** Estabelecimentos no ranking do mês. PROVISÓRIO. */
const TOP_MERCHANTS = 5;
/** Meses anteriores na média de comparação. PROVISÓRIO. */
const AVERAGE_MONTHS = 3;
/** Janela padrão da busca de lançamentos (sem `from`). PROVISÓRIO. */
const SEARCH_DEFAULT_DAYS = 90;

interface MonthSources {
  totals: SpendingTotals;
  sums: CategorySpending[];
  topMerchants: MerchantTotal[];
  /** Gasto dos 3 meses anteriores juntos; `null` se algum não tem lançamento. */
  previousSums: CategorySpending[] | null;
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

/** Entradas, saídas (`null` sem conta conectada) e gasto por categoria de cima num mês. */
export type MonthSpending = SpendingMonthlyResponse["months"][number] & {
  categories: CategoryTotal[];
};

export interface CategoryPeriodTotal {
  /** `null` = sem categoria. */
  categoryId: string | null;
  name: string;
  spentCents: number;
}

/**
 * Análises de gastos (E06): para onde foi o dinheiro no mês e ao longo do tempo. Lê só pelos
 * services do C1; a regra de gasto e receita é a de `shared/spending`. Sem nenhuma conta
 * conectada, os totais são `null` (não zero). O plano corta os meses que cada um vê. Exportado para o painel, as tools do Lobo
 * Guará (E12) e o simulador com gastos (E16).
 */
@Injectable()
export class InsightsService {
  constructor(
    private readonly database: Database,
    private readonly transactions: TransactionsService,
    private readonly accounts: AccountsService,
    private readonly categories: CategoriesService,
    private readonly plans: PlanLimitsService,
  ) {}

  async spending(
    userId: string,
    month: string | undefined,
    now = new Date(),
  ): Promise<SpendingSummaryResponse> {
    const target = await this.plans.visibleMonth(userId, month, now);
    const names = categoryNames((await this.categories.list(userId)).data);
    const sources = await this.database.withUser(userId, async (tx) =>
      (await this.accounts.balances(tx, userId))
        ? this.loadMonth(tx, userId, monthDaysUntil(target, dayKeyInSaoPaulo(now)))
        : null,
    );
    if (!sources) {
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
    const { spentCents, incomeCents } = sources.totals;
    return {
      month: target,
      hasAccounts: true,
      spentCents,
      incomeCents,
      balanceCents: incomeCents - spentCents,
      categories: toCategoryRows(sources, names),
      topMerchants: sources.topMerchants,
    };
  }

  /** Gasto por categoria de cima num período qualquer (dias de SP, inclusive), do maior ao menor. */
  async categoryTotals(
    userId: string,
    range: { from: string; to: string },
  ): Promise<CategoryPeriodTotal[]> {
    const names = categoryNames((await this.categories.list(userId)).data);
    const sums = await this.database.withUser(userId, (tx) =>
      this.transactions.sumsByCategory(tx, userId, range),
    );
    return totalsByCategory(sums, names.parentOf).map(({ categoryId, spentCents }) => ({
      categoryId,
      name: nameOfCategory(names, categoryId),
      spentCents,
    }));
  }

  /** Gasto e receita mês a mês (o atual incluso), só dos meses que o plano mostra. */
  async monthly(
    userId: string,
    months: number,
    now = new Date(),
  ): Promise<SpendingMonthlyResponse> {
    const visibleMonths = await this.plans.visibleMonths(userId, months);
    return this.database.withUser(userId, async (tx) => {
      const totals = await this.transactions.monthlyTotals(tx, userId, {
        months: visibleMonths,
        now,
      });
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

  /**
   * O gasto por categoria dos últimos `months` meses, do mais antigo ao atual. O detalhe por
   * categoria segue a regra de relatório do plano, que pode ser mais curta que a dos totais.
   */
  async monthlyByCategory(
    userId: string,
    months: number,
    now = new Date(),
  ): Promise<MonthSpending[]> {
    const { hasAccounts, months: allTotals } = await this.monthly(userId, months, now);
    const visibleMonths = new Set(
      await this.plans.filterVisibleMonths(
        userId,
        allTotals.map(({ month }) => month),
        now,
      ),
    );
    const totals = allTotals.filter(({ month }) => visibleMonths.has(month));
    const [first] = totals;
    if (!hasAccounts || !first) return totals.map((total) => ({ ...total, categories: [] }));
    const { parentOf } = categoryNames((await this.categories.list(userId)).data);
    const sums = await this.database.withUser(userId, (tx) =>
      this.transactions.sumsByMonthAndCategory(tx, userId, {
        from: `${first.month}-01`,
        to: dayKeyInSaoPaulo(now),
      }),
    );
    return totals.map((total) => ({
      ...total,
      categories: totalsByCategory(
        sums.filter(({ month }) => month === total.month),
        parentOf,
      ),
    }));
  }

  /** Entradas e saídas de cada dia do mês (do dia 1 até hoje, ou o mês inteiro se fechado). */
  async daily(userId: string, month?: string, now = new Date()): Promise<SpendingDailyResponse> {
    const target = await this.plans.visibleMonth(userId, month, now);
    const range = monthDaysUntil(target, dayKeyInSaoPaulo(now));
    const daysInMonth = Number(lastDayOfMonth(target).slice(8));
    const throughDay = Number(range.to.slice(8));
    return this.database.withUser(userId, async (tx) => {
      if (!(await this.accounts.balances(tx, userId))) {
        return { hasAccounts: false, month: target, daysInMonth, throughDay, days: [] };
      }
      const totals = new Map(
        (await this.transactions.totalsByDay(tx, userId, range)).map((day) => [
          Number(day.occurredOn.slice(8)),
          day,
        ]),
      );
      const days = Array.from({ length: throughDay }, (_, index) => ({
        day: index + 1,
        incomeCents: totals.get(index + 1)?.incomeCents ?? 0,
        spentCents: totals.get(index + 1)?.spentCents ?? 0,
      }));
      return { hasAccounts: true, month: target, daysInMonth, throughDay, days };
    });
  }

  /** Uma categoria (com as subcategorias) no mês e uma página dos lançamentos dela. */
  category(
    userId: string,
    id: string,
    { month, cursor, limit }: SpendingCategoryQuery,
    now = new Date(),
  ): Promise<SpendingCategoryResponse> {
    return this.loadCategory({ userId, id, month, now }, (tx, filter) =>
      this.transactions.list(tx, userId, { ...filter, cursor, limit }),
    );
  }

  /** Uma categoria (com as subcategorias) e todos os lançamentos dela no mês. */
  categoryMonth(
    userId: string,
    id: string,
    month: string | undefined,
    now = new Date(),
  ): Promise<SpendingCategoryResponse> {
    return this.loadCategory({ userId, id, month, now }, async (tx, filter) => ({
      data: await this.transactions.listAll(tx, userId, filter),
      nextCursor: null,
    }));
  }

  /**
   * Busca de lançamentos para as tools do Lobo Guará (E12): período (cortado pelo histórico do
   * plano), categoria (com as subcategorias), texto e sentido, do mais recente ao mais antigo.
   */
  async search(
    userId: string,
    filter: TransactionSearch,
    now = new Date(),
  ): Promise<TransactionSearchResult> {
    const today = dayKeyInSaoPaulo(now);
    const to = filter.to && filter.to < today ? filter.to : today;
    const wanted = filter.from ?? addDaysToDayKey(to, -SEARCH_DEFAULT_DAYS);
    if (wanted > to) {
      throw AppException.invalidField("from", "O início do período vem depois do fim.");
    }
    const historyStart = await this.plans.historyStart(userId, now);
    if (historyStart !== null && to < historyStart) {
      await this.plans.assertMonth(userId, to.slice(0, 7), now);
    }
    const from = historyStart !== null && wanted < historyStart ? historyStart : wanted;
    const names = categoryNames((await this.categories.list(userId)).data);
    const categoryIds =
      filter.categoryId === undefined ? undefined : categoryScope(names, filter.categoryId);
    if (filter.categoryId !== undefined && !categoryIds) {
      throw AppException.notFound("Não encontramos essa categoria.");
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

  private async loadCategory(
    { userId, id, month, now }: { userId: string; id: string; month?: string; now: Date },
    loadTransactions: (
      tx: DbExecutor,
      filter: TransactionFilter,
    ) => Promise<CursorPage<TransactionItem>>,
  ): Promise<SpendingCategoryResponse> {
    const target = await this.plans.visibleMonth(userId, month, now);
    const names = categoryNames((await this.categories.list(userId)).data);
    const categoryIds = categoryScope(names, id);
    if (!categoryIds) throw AppException.notFound("Não encontramos essa categoria.");
    const categoryId = id === UNCATEGORIZED_ID ? null : id;
    const category = { categoryId, name: nameOfCategory(names, categoryId), month: target };
    const filter = { ...monthDaysUntil(target, dayKeyInSaoPaulo(now)), categoryIds };
    return this.database.withUser(userId, async (tx) => {
      if (!(await this.accounts.balances(tx, userId))) {
        return { ...category, spentCents: null, transactions: { data: [], nextCursor: null } };
      }
      const { spentCents } = await this.transactions.totals(tx, userId, filter);
      const page = await loadTransactions(tx, filter);
      return {
        ...category,
        spentCents,
        transactions: { data: page.data.map(toSpendingTransaction), nextCursor: page.nextCursor },
      };
    });
  }

  /** O que a análise do mês usa: o mês, os 3 anteriores e os maiores estabelecimentos. */
  private async loadMonth(
    tx: DbExecutor,
    userId: string,
    range: { from: string; to: string },
  ): Promise<MonthSources> {
    const previousRange = {
      from: addMonthsToDayKey(range.from, -AVERAGE_MONTHS),
      to: addDaysToDayKey(range.from, -1),
    };
    const months = await this.transactions.monthsWithTransactions(tx, userId, previousRange);
    return {
      totals: await this.transactions.totals(tx, userId, range),
      sums: await this.transactions.sumsByCategory(tx, userId, range),
      topMerchants: await this.transactions.topMerchants(tx, userId, range, TOP_MERCHANTS),
      // A média só vale com os 3 meses anteriores completos.
      previousSums:
        months.size === AVERAGE_MONTHS
          ? await this.transactions.sumsByCategory(tx, userId, previousRange)
          : null,
    };
  }
}

function nameOfCategory({ nameOf }: CategoryNames, categoryId: string | null): string {
  return categoryId ? (nameOf.get(categoryId) ?? categoryId) : UNCATEGORIZED_NAME;
}

/** Cada categoria de cima com gasto no mês: a parte no total e a variação contra a média. */
function toCategoryRows(
  { totals, sums, previousSums }: MonthSources,
  names: CategoryNames,
): SpendingSummaryResponse["categories"] {
  const averages =
    previousSums &&
    new Map(
      totalsByCategory(previousSums, names.parentOf).map((total) => [
        total.categoryId,
        Math.round(total.spentCents / AVERAGE_MONTHS),
      ]),
    );
  return totalsByCategory(sums, names.parentOf).map((total) => {
    const averageCents = averages && (averages.get(total.categoryId) ?? 0);
    return {
      categoryId: total.categoryId,
      name: nameOfCategory(names, total.categoryId),
      spentCents: total.spentCents,
      count: total.count,
      sharePct: shareOf(total.spentCents, totals.spentCents),
      averageCents,
      changePct: changeVsAverage(total.spentCents, averageCents),
      subcategories: total.subcategories.map(({ categoryId, spentCents }) => ({
        categoryId,
        name: nameOfCategory(names, categoryId),
        spentCents,
      })),
    };
  });
}
