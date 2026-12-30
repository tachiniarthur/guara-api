import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { AccountsReadService } from "@/modules/accounts/accounts-read.service";
import { BudgetsService } from "@/modules/budgets/budgets.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import { InsightsService } from "@/modules/insights/insights.service";
import {
  type BudgetDetailScreenResponse,
  type BudgetOptionsScreenResponse,
  type BudgetPreviewQuery,
  type BudgetPreviewScreenResponse,
  type BudgetsScreenResponse,
  PAGINATION_MAX_LIMIT,
} from "@/shared/schemas";
import { toBudgetDetailScreen } from "./budget-detail.mapper";
import { toBudgetPreviewScreen } from "./budget-preview.mapper";
import { isCategoryBudget } from "./budget-progress";
import { toBudgetsScreen } from "./budgets-screen.mapper";

/** Meses lidos na lista de tetos e no gráfico de um teto (o atual incluso). */
const LISTED_MONTHS = 3;
const CHART_MONTHS = 6;

/** Os tetos por categoria do mês atual e a página de um. */
@Injectable()
export class BudgetsScreenService {
  constructor(
    private readonly budgets: BudgetsService,
    private readonly insights: InsightsService,
    private readonly accounts: AccountsReadService,
    private readonly categories: CategoriesService,
  ) {}

  async list(userId: string, now = new Date()): Promise<BudgetsScreenResponse> {
    const [budgets, months] = await Promise.all([
      this.budgets.summary(userId, undefined, now),
      this.insights.monthlyByCategory(userId, LISTED_MONTHS, now),
    ]);
    return toBudgetsScreen({ budgets, previousMonths: months.slice(0, -1).reverse() });
  }

  async get(userId: string, id: string, now = new Date()): Promise<BudgetDetailScreenResponse> {
    const summary = await this.budgets.summary(userId, undefined, now);
    const item = summary.items.filter(isCategoryBudget).find(({ budget }) => budget.id === id);
    if (!item) throw AppException.notFound("Não encontramos esse teto.");
    const [months, category, accounts] = await Promise.all([
      this.insights.monthlyByCategory(userId, CHART_MONTHS, now),
      this.insights.category(userId, item.budget.categoryId, { limit: PAGINATION_MAX_LIMIT }, now),
      this.accounts.list(userId),
    ]);
    return toBudgetDetailScreen({ item, month: summary.month, months, category, accounts });
  }

  /** As categorias de gasto que ainda não têm teto, na ordem de exibição. */
  async getOptions(userId: string): Promise<BudgetOptionsScreenResponse> {
    const [categories, budgets] = await Promise.all([
      this.categories.list(userId),
      this.budgets.list(userId),
    ]);
    const taken = new Set(budgets.data.map(({ categoryId }) => categoryId));
    return {
      categories: categories.data
        .filter(({ id, kind }) => kind === "expense" && !taken.has(id))
        .map(({ id, name }) => ({ id, name })),
    };
  }

  async preview(
    userId: string,
    { categoryId, limitCents }: BudgetPreviewQuery,
    now = new Date(),
  ): Promise<BudgetPreviewScreenResponse> {
    const [categories, months] = await Promise.all([
      this.categories.list(userId),
      this.insights.monthlyByCategory(userId, CHART_MONTHS, now),
    ]);
    const category = categories.data.find(({ id }) => id === categoryId);
    if (!category) throw AppException.notFound("Não encontramos essa categoria.");
    return toBudgetPreviewScreen({ category, limitCents: limitCents ?? null, months }, now);
  }
}
