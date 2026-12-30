import { Injectable } from "@nestjs/common";
import { PlanLimitsService } from "@/common/plans";
import { AnomaliesService } from "@/modules/anomalies/anomalies.service";
import { BudgetsService } from "@/modules/budgets/budgets.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import { DashboardService } from "@/modules/dashboard/dashboard.service";
import { GoalsService } from "@/modules/goals/goals.service";
import { InsightsService } from "@/modules/insights/insights.service";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { SubscriptionsService } from "@/modules/subscriptions/subscriptions.service";
import { TransactionsReadService } from "@/modules/transactions/transactions-read.service";
import { UsersService } from "@/modules/users/users.service";
import type { HomeScreenResponse } from "@/shared/schemas";
import { toHomeScreen } from "./home-screen.mapper";

/** O gráfico do ano vai de janeiro ao mês atual; o resumo compara os dois últimos meses. */
const CASH_FLOW_MONTHS = 12;
const RECENT_TRANSACTIONS = 5;

/** Junta, pelos services dos outros módulos, tudo o que o Início mostra. */
@Injectable()
export class HomeScreenService {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly insights: InsightsService,
    private readonly budgets: BudgetsService,
    private readonly transactions: TransactionsReadService,
    private readonly anomalies: AnomaliesService,
    private readonly subscriptions: SubscriptionsService,
    private readonly investments: InvestmentsService,
    private readonly goals: GoalsService,
    private readonly categories: CategoriesService,
    private readonly users: UsersService,
    private readonly plans: PlanLimitsService,
  ) {}

  async get(userId: string, now = new Date()): Promise<HomeScreenResponse> {
    const loadMonthly = async () =>
      this.insights.monthly(userId, await this.plans.visibleMonths(userId, CASH_FLOW_MONTHS), now);
    const [
      dashboard,
      daily,
      monthly,
      spending,
      budgets,
      transactions,
      anomalies,
      subscriptions,
      allocation,
      goals,
      categories,
      me,
    ] = await Promise.all([
      this.dashboard.get(userId, now),
      this.insights.daily(userId, undefined, now),
      loadMonthly(),
      this.insights.spending(userId, undefined, now),
      this.budgets.summary(userId, undefined, now),
      this.transactions.list(userId, { limit: RECENT_TRANSACTIONS }),
      this.anomalies.list(userId, { status: "pending" }),
      this.subscriptions.list(userId, { status: "active" }, now),
      this.investments.allocation(userId, now),
      this.goals.list(userId, now),
      this.categories.list(userId),
      this.users.getMe(userId),
    ]);
    return toHomeScreen(
      {
        dashboard,
        daily,
        monthly,
        spending,
        budgets,
        transactions,
        anomalies,
        subscriptions,
        allocation,
        goals,
        categories,
        me,
      },
      now,
    );
  }
}
