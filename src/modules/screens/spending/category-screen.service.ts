import { Injectable } from "@nestjs/common";
import { PlanLimitsService } from "@/common/plans";
import { AccountsReadService } from "@/modules/accounts/accounts-read.service";
import { AnomaliesService } from "@/modules/anomalies/anomalies.service";
import { BudgetsService } from "@/modules/budgets/budgets.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import { InsightsService } from "@/modules/insights/insights.service";
import {
  type CategoryScreenResponse,
  PAGINATION_MAX_LIMIT,
  type SpendingCategoryResponse,
} from "@/shared/schemas";
import { toCategoryScreen } from "./category-screen.mapper";

/** Junta tudo o que a página de uma categoria mostra num mês. */
@Injectable()
export class CategoryScreenService {
  constructor(
    private readonly insights: InsightsService,
    private readonly budgets: BudgetsService,
    private readonly anomalies: AnomaliesService,
    private readonly accounts: AccountsReadService,
    private readonly categories: CategoriesService,
    private readonly plans: PlanLimitsService,
  ) {}

  async get(
    userId: string,
    categoryId: string,
    month: string | undefined,
    now = new Date(),
  ): Promise<CategoryScreenResponse> {
    if (month) await this.plans.assertMonth(userId, month, now);
    const [category, summary, budgets, accounts, categories, pendingAnomalies] = await Promise.all([
      this.loadCategoryMonth(userId, categoryId, month, now),
      this.insights.spending(userId, month, now),
      this.budgets.summary(userId, month, now),
      this.accounts.list(userId),
      this.categories.list(userId),
      this.anomalies.list(userId, { status: "pending" }),
    ]);
    return toCategoryScreen(
      { category, summary, budgets, accounts, categories, pendingAnomalies },
      now,
    );
  }

  /** A categoria com todos os lançamentos do mês, página por página. */
  private async loadCategoryMonth(
    userId: string,
    categoryId: string,
    month: string | undefined,
    now: Date,
  ): Promise<SpendingCategoryResponse> {
    const loadPage = (cursor?: string) =>
      this.insights.category(
        userId,
        categoryId,
        { month, cursor, limit: PAGINATION_MAX_LIMIT },
        now,
      );
    const category = await loadPage();
    const data = [...category.transactions.data];
    let cursor = category.transactions.nextCursor;
    while (cursor !== null) {
      const { transactions } = await loadPage(cursor);
      data.push(...transactions.data);
      cursor = transactions.nextCursor;
    }
    return { ...category, transactions: { data, nextCursor: null } };
  }
}
