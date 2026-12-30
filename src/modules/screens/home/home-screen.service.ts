import { Injectable } from "@nestjs/common";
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
  ) {}

  async get(userId: string, now = new Date()): Promise<HomeScreenResponse> {
    // O painel e os blocos da tela usam as mesmas leituras.
    const portfolio = this.investments.overview(userId, now);
    const shared = {
      investments: portfolio.then(({ summary }) => summary),
      spending: this.insights.spending(userId, undefined, now),
      budgets: this.budgets.summary(userId, undefined, now),
      subscriptions: this.subscriptions.list(userId, {}, now),
      goals: this.goals.list(userId, now),
    };
    const [
      dashboard,
      { allocation },
      spending,
      budgets,
      subscriptions,
      goals,
      daily,
      monthly,
      transactions,
      anomalies,
      categories,
      me,
    ] = await Promise.all([
      this.dashboard.build(userId, shared, now),
      portfolio,
      shared.spending,
      shared.budgets,
      shared.subscriptions,
      shared.goals,
      this.insights.daily(userId, undefined, now),
      this.insights.monthly(userId, CASH_FLOW_MONTHS, now),
      this.transactions.list(userId, { limit: RECENT_TRANSACTIONS }),
      this.anomalies.list(userId, { status: "pending" }),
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
        activeSubscriptions: subscriptions.data.filter(({ status }) => status === "active"),
        allocation,
        goals,
        categories,
        me,
      },
      now,
    );
  }
}
