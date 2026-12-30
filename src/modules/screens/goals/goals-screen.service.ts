import { Injectable } from "@nestjs/common";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { GoalsService } from "@/modules/goals/goals.service";
import { InsightsService } from "@/modules/insights/insights.service";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type {
  GoalPositionOptionsResponse,
  GoalPreviewQuery,
  GoalPreviewResponse,
  GoalScreenResponse,
  GoalsScreenResponse,
} from "@/shared/schemas";
import { type GoalPosition, toGoalView } from "./goal-view";
import { toGoalPositionOptions, toGoalPreview, toGoalsScreen } from "./goals-screen.mapper";

/** Metas (lista e página de uma) e as posições que podem contar para elas. */
@Injectable()
export class GoalsScreenService {
  constructor(
    private readonly goals: GoalsService,
    private readonly investments: InvestmentsService,
    private readonly insights: InsightsService,
    private readonly plans: PlanLimitsService,
  ) {}

  async getOverview(userId: string, now = new Date()): Promise<GoalsScreenResponse> {
    const goalList = this.goals.list(userId, now);
    const [goals, positions, monthly, { limit }] = await Promise.all([
      goalList,
      goalList.then(({ data }) =>
        data.some(({ positionIds }) => positionIds.length > 0)
          ? this.listPositions(userId, now)
          : [],
      ),
      this.insights.monthly(userId, 1, now),
      this.plans.check(userId, PlanFeature.GOALS),
    ]);
    return toGoalsScreen({ goals: goals.data, positions, monthly, limit }, now);
  }

  async getGoal(userId: string, id: string, now = new Date()): Promise<GoalScreenResponse> {
    const goal = await this.goals.get(userId, id, now);
    const positions = goal.positionIds.length > 0 ? await this.listPositions(userId, now) : [];
    return toGoalView(goal, positions, dayKeyInSaoPaulo(now));
  }

  async listPositionOptions(
    userId: string,
    now = new Date(),
  ): Promise<GoalPositionOptionsResponse> {
    return toGoalPositionOptions(await this.listPositions(userId, now));
  }

  async preview(
    userId: string,
    query: GoalPreviewQuery,
    now = new Date(),
  ): Promise<GoalPreviewResponse> {
    const positions = query.positionIds ? await this.listPositions(userId, now) : [];
    return toGoalPreview(query, positions, now);
  }

  private async listPositions(userId: string, now: Date): Promise<GoalPosition[]> {
    const query = { groupBy: "none", sortBy: "value", order: "desc" } as const;
    return (await this.investments.list(userId, query, now)).data;
  }
}
