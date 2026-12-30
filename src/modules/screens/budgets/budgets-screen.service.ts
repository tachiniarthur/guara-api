import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanLimitsService } from "@/common/plans";
import { AccountsReadService } from "@/modules/accounts/accounts-read.service";
import { BudgetsService } from "@/modules/budgets/budgets.service";
import { InsightsService } from "@/modules/insights/insights.service";
import { addMonthsToDayKey, monthKeyInSaoPaulo } from "@/shared/dates";
import {
  type BudgetDetailScreenResponse,
  type BudgetsScreenResponse,
  PAGINATION_MAX_LIMIT,
  type SpendingSummaryResponse,
} from "@/shared/schemas";
import { toBudgetDetailScreen } from "./budget-detail.mapper";
import { isCategoryBudget } from "./budget-progress";
import { toBudgetsScreen } from "./budgets-screen.mapper";

/** Meses anteriores na lista de tetos e no gráfico de um teto. */
const LISTED_MONTHS = 2;
const CHART_PREVIOUS_MONTHS = 5;

/** Os tetos por categoria do mês atual e a página de um. */
@Injectable()
export class BudgetsScreenService {
  constructor(
    private readonly budgets: BudgetsService,
    private readonly insights: InsightsService,
    private readonly accounts: AccountsReadService,
    private readonly plans: PlanLimitsService,
  ) {}

  async list(userId: string, now = new Date()): Promise<BudgetsScreenResponse> {
    const [budgets, previousMonths] = await Promise.all([
      this.budgets.summary(userId, undefined, now),
      this.previousMonths(userId, LISTED_MONTHS, now),
    ]);
    return toBudgetsScreen({ budgets, previousMonths });
  }

  async get(userId: string, id: string, now = new Date()): Promise<BudgetDetailScreenResponse> {
    const summary = await this.budgets.summary(userId, undefined, now);
    const item = summary.items.filter(isCategoryBudget).find(({ budget }) => budget.id === id);
    if (!item) throw AppException.notFound("Não encontramos esse teto.");
    const [currentMonth, previousMonths, category, accounts] = await Promise.all([
      this.insights.spending(userId, undefined, now),
      this.previousMonths(userId, CHART_PREVIOUS_MONTHS, now),
      this.insights.category(userId, item.budget.categoryId, { limit: PAGINATION_MAX_LIMIT }, now),
      this.accounts.list(userId),
    ]);
    return toBudgetDetailScreen({
      item,
      month: summary.month,
      months: [...previousMonths.reverse(), currentMonth],
      category,
      accounts,
    });
  }

  /** Os meses antes do atual que o plano mostra, do mais novo ao mais antigo. */
  private async previousMonths(
    userId: string,
    count: number,
    now: Date,
  ): Promise<SpendingSummaryResponse[]> {
    const currentMonth = monthKeyInSaoPaulo(now);
    const months = Array.from({ length: count }, (_, index) =>
      addMonthsToDayKey(`${currentMonth}-01`, -(index + 1)).slice(0, 7),
    );
    const visible = await this.plans.filterVisibleMonths(userId, months, now);
    return Promise.all(visible.map((month) => this.insights.spending(userId, month, now)));
  }
}
