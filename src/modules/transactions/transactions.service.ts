import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import type { CursorPage } from "@/shared/schemas";
import type { CategorySpending, MerchantTotal } from "@/shared/spending";
import {
  type CategorySource,
  type DayTotals,
  type MonthCategorySpending,
  type MonthlyTotals,
  type SpendingTotals,
  type TransactionFilter,
  type TransactionItem,
  type TransactionListFilter,
  TransactionsRepository,
} from "./transactions.repository";

export type {
  CategorySource,
  DayTotals,
  MonthCategorySpending,
  MonthlyTotals,
  SpendingTotals,
  TransactionFilter,
  TransactionItem,
  TransactionListFilter,
} from "./transactions.repository";

const MAX_PAGE_SIZE = 500;

/**
 * Contrato C1: leitura dos lançamentos e a troca de categoria. Todo método recebe o executor de
 * quem chama (`withUser()` no HTTP, `ServiceDatabase` no worker, como o `categorize` do C2).
 * Totais seguem `shared/spending`.
 */
@Injectable()
export class TransactionsService {
  constructor(private readonly repository: TransactionsRepository) {}

  /** Lançamentos do mais recente ao mais antigo, paginados por cursor. */
  list(
    db: DbExecutor,
    userId: string,
    filter: TransactionListFilter,
  ): Promise<CursorPage<TransactionItem>> {
    return this.repository.list(db, userId, filter);
  }

  /** Todos os lançamentos do filtro, do mais recente ao mais antigo. */
  async listAll(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<TransactionItem[]> {
    const items: TransactionItem[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.repository.list(db, userId, {
        ...filter,
        cursor,
        limit: MAX_PAGE_SIZE,
      });
      items.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return items;
  }

  count(db: DbExecutor, userId: string, filter: TransactionFilter): Promise<number> {
    return this.repository.count(db, userId, filter);
  }

  /** Os maiores lançamentos do filtro, do maior ao menor. */
  largest(
    db: DbExecutor,
    userId: string,
    filter: TransactionListFilter,
  ): Promise<TransactionItem[]> {
    return this.repository.largest(db, userId, filter);
  }

  /** O maior lançamento de cada dia do filtro, um por sentido. */
  largestByDay(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<TransactionItem[]> {
    return this.repository.largestByDay(db, userId, filter);
  }

  /** Entradas menos saídas de cada dia com lançamento no filtro (`YYYY-MM-DD` → centavos). */
  netByDay(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<Map<string, number>> {
    return this.repository.netByDay(db, userId, filter);
  }

  /** Gasto e receita somados dos lançamentos do filtro. */
  totals(db: DbExecutor, userId: string, filter: TransactionFilter): Promise<SpendingTotals> {
    return this.repository.totals(db, userId, filter);
  }

  /** Gasto e receita de cada dia com lançamento no filtro. */
  totalsByDay(db: DbExecutor, userId: string, filter: TransactionFilter): Promise<DayTotals[]> {
    return this.repository.totalsByDay(db, userId, filter);
  }

  /** Gasto por categoria no filtro, do maior ao menor. */
  sumsByCategory(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<CategorySpending[]> {
    return this.repository.sumsByCategory(db, userId, filter);
  }

  /** Gasto por categoria em cada mês do filtro (só as que têm gasto). */
  sumsByMonthAndCategory(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<MonthCategorySpending[]> {
    return this.repository.sumsByMonthAndCategory(db, userId, filter);
  }

  /** Estabelecimentos com maior gasto no filtro, até `limit`. */
  topMerchants(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
    limit: number,
  ): Promise<MerchantTotal[]> {
    return this.repository.topMerchants(db, userId, filter, limit);
  }

  /** Meses (`YYYY-MM`) do filtro com algum lançamento. */
  monthsWithTransactions(
    db: DbExecutor,
    userId: string,
    filter: TransactionFilter,
  ): Promise<Set<string>> {
    return this.repository.monthsWithTransactions(db, userId, filter);
  }

  /** Gasto e receita dos últimos `months` meses, do mais antigo ao atual (sem dado: zero). */
  monthlyTotals(
    db: DbExecutor,
    userId: string,
    options: { months: number; now?: Date },
  ): Promise<MonthlyTotals[]> {
    return this.repository.monthlyTotals(db, userId, options);
  }

  /** Troca a categoria; uma escolha à mão só outra à mão sobrescreve. Devolve quantos mudaram. */
  setCategory(
    db: DbExecutor,
    userId: string,
    transactionIds: string[],
    categoryId: string | null,
    source: CategorySource,
  ): Promise<number> {
    return this.repository.setCategory(db, userId, transactionIds, categoryId, source);
  }

  /** Grava (ou limpa, com `null`) a nota do usuário. Devolve se o lançamento existe. */
  setNote(
    db: DbExecutor,
    userId: string,
    transactionId: string,
    note: string | null,
  ): Promise<boolean> {
    return this.repository.setNote(db, userId, transactionId, note);
  }

  /** Estabelecimentos (`merchant_key`) distintos dos lançamentos informados, sem os nulos. */
  merchantKeysOf(db: DbExecutor, userId: string, transactionIds: string[]): Promise<string[]> {
    return this.repository.merchantKeysOf(db, userId, transactionIds);
  }

  /** Lançamentos pelos ids (só os do usuário), na ordem de data. */
  byIds(db: DbExecutor, userId: string, ids: string[]): Promise<TransactionItem[]> {
    return this.repository.byIds(db, userId, ids);
  }

  /** Dia do lançamento mais antigo do usuário; `null` sem nenhum. */
  firstTransactionOn(db: DbExecutor, userId: string): Promise<string | null> {
    return this.repository.firstTransactionOn(db, userId);
  }
}
