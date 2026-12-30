import { Injectable } from "@nestjs/common";
import { BelongingsService } from "@/modules/belongings/belongings.service";
import { GoalsService } from "@/modules/goals/goals.service";
import { InsightsService } from "@/modules/insights/insights.service";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { InvestorProfileService } from "@/modules/investor-profile/investor-profile.service";
import { SimulationInputsService } from "@/modules/simulations/simulation-inputs.service";
import { SimulationsService } from "@/modules/simulations/simulations.service";
import type {
  GoalSimulatorQuery,
  GoalSimulatorResponse,
  RetirementSimulatorQuery,
  RetirementSimulatorResponse,
  SavedSimulationsScreenResponse,
  SpendingCutSimulatorQuery,
  SpendingCutSimulatorResponse,
} from "@/shared/schemas";
import { toGoalSimulator } from "./goal-simulator.mapper";
import { toRetirementSimulator } from "./retirement-simulator.mapper";
import { toSavedSimulationsScreen } from "./saved-simulations.mapper";
import { type SimulatorContext, toSimulatorContext } from "./simulator-context";
import { toSpendingCutSimulator } from "./spending-cut-simulator.mapper";

const HISTORY_MONTHS = 12;
/** A inflação em uso é a mesma em qualquer prazo. */
const ANY_HORIZON_MONTHS = 12;

/** As três simulações com os números da pessoa, recalculadas a cada premissa, e as salvas. */
@Injectable()
export class SimulatorScreenService {
  constructor(
    private readonly simulations: SimulationsService,
    private readonly inputs: SimulationInputsService,
    private readonly investments: InvestmentsService,
    private readonly insights: InsightsService,
    private readonly investorProfile: InvestorProfileService,
    private readonly belongings: BelongingsService,
    private readonly goals: GoalsService,
  ) {}

  async getRetirement(
    userId: string,
    query: RetirementSimulatorQuery,
    now = new Date(),
  ): Promise<RetirementSimulatorResponse> {
    return toRetirementSimulator(await this.loadContext(userId, now), query);
  }

  async getGoal(
    userId: string,
    query: GoalSimulatorQuery,
    now = new Date(),
  ): Promise<GoalSimulatorResponse> {
    return toGoalSimulator(await this.loadContext(userId, now), query);
  }

  async getSpendingCut(
    userId: string,
    query: SpendingCutSimulatorQuery,
    now = new Date(),
  ): Promise<SpendingCutSimulatorResponse> {
    return toSpendingCutSimulator(await this.loadContext(userId, now), query);
  }

  async listSaved(userId: string): Promise<SavedSimulationsScreenResponse> {
    return toSavedSimulationsScreen((await this.simulations.list(userId)).data);
  }

  private async loadContext(userId: string, now: Date): Promise<SimulatorContext> {
    const [portfolio, suggestions, monthly, investorProfile, belongings, goals, rates] =
      await Promise.all([
        this.investments.investedValue(userId, now),
        this.inputs.spendingSuggestions(userId, now),
        this.insights.monthly(userId, HISTORY_MONTHS, now),
        this.investorProfile.getCurrent(userId),
        this.belongings.list(userId),
        this.goals.list(userId, now),
        this.simulations.referenceRates(userId),
      ]);
    const assumptions = this.simulations.defaultAssumptionsFor(rates, ANY_HORIZON_MONTHS);
    return toSimulatorContext(
      {
        investedCents: portfolio.valueCents,
        suggestions,
        monthly,
        investorProfile: investorProfile.profile,
        belongings: belongings.data,
        goals: goals.data,
        annualInflationPct: assumptions?.annualInflationPct ?? null,
      },
      now,
    );
  }
}
