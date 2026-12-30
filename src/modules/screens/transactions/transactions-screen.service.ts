import { Injectable } from "@nestjs/common";
import { AccountsReadService } from "@/modules/accounts/accounts-read.service";
import { AnomaliesService } from "@/modules/anomalies/anomalies.service";
import { BudgetsService } from "@/modules/budgets/budgets.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import { InsightsService } from "@/modules/insights/insights.service";
import { TransactionsReadService } from "@/modules/transactions/transactions-read.service";
import { categoryNames } from "@/shared/categories";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import {
  PAGINATION_MAX_LIMIT,
  type TransactionDaysQuery,
  type TransactionDaysResponse,
  type TransactionDetailScreenResponse,
  type TransactionsScreenResponse,
} from "@/shared/schemas";
import { toLabelSources, toTransactionDays } from "./transaction-days";
import { toTransactionDetailScreen } from "./transaction-detail.mapper";
import { toTransactionsScreen } from "./transactions-screen.mapper";

/** Lançamentos do mês atual (resumo e lista) e o detalhe de um. */
@Injectable()
export class TransactionsScreenService {
  constructor(
    private readonly transactions: TransactionsReadService,
    private readonly insights: InsightsService,
    private readonly budgets: BudgetsService,
    private readonly anomalies: AnomaliesService,
    private readonly accounts: AccountsReadService,
    private readonly categories: CategoriesService,
  ) {}

  async getSummary(userId: string, now = new Date()): Promise<TransactionsScreenResponse> {
    const [firstTransaction, summary, accounts, pendingAnomalies] = await Promise.all([
      this.transactions.list(userId, { ...currentPeriod(now), limit: 1 }),
      this.insights.spending(userId, undefined, now),
      this.accounts.list(userId),
      this.anomalies.list(userId, { status: "pending" }),
    ]);
    return toTransactionsScreen({
      hasTransactions: firstTransaction.data.length > 0,
      summary,
      accounts,
      pendingAnomalies,
    });
  }

  async listDays(
    userId: string,
    { q, bank, cursor }: TransactionDaysQuery,
    now = new Date(),
  ): Promise<TransactionDaysResponse> {
    const [accounts, categories, pendingAnomalies] = await Promise.all([
      this.accounts.list(userId),
      this.categories.list(userId),
      this.anomalies.list(userId, { status: "pending" }),
    ]);
    const accountIds = bank
      ? accounts.data.filter((account) => account.institutionName === bank).map(({ id }) => id)
      : undefined;
    const page = await this.transactions.search(userId, {
      ...currentPeriod(now),
      text: q,
      accountIds,
      cursor,
      limit: PAGINATION_MAX_LIMIT,
    });
    const labelSources = toLabelSources(
      accounts.data,
      categoryNames(categories.data),
      pendingAnomalies,
    );
    const days = toTransactionDays(page.data, labelSources, now, page.netCentsByDay);
    return { days, nextCursor: page.nextCursor };
  }

  async getDetail(userId: string, id: string): Promise<TransactionDetailScreenResponse> {
    const [transaction, accounts, categories, pendingAnomalies, budgets] = await Promise.all([
      this.transactions.get(userId, id),
      this.accounts.list(userId),
      this.categories.list(userId),
      this.anomalies.list(userId, { status: "pending" }),
      this.budgets.list(userId),
    ]);
    return toTransactionDetailScreen({
      transaction,
      accounts,
      categories,
      pendingAnomalies,
      budgets,
    });
  }
}

/** Do dia 1º até hoje. */
function currentPeriod(now: Date): { from: string; to: string } {
  const today = dayKeyInSaoPaulo(now);
  return { from: `${today.slice(0, 7)}-01`, to: today };
}
