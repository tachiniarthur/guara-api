import { Injectable } from "@nestjs/common";
import { PlanFeature, PlanLimitsService, checkFeature } from "@/common/plans";
import type { AssistantId } from "@/shared/ai";
import { monthKeyInSaoPaulo } from "@/shared/dates";
import { AVAILABLE_PLANS, type PlanDefinition, activeSpecialists } from "@/shared/plans";
import type { MyPlanResponse, Plan, PlanListResponse } from "@/shared/schemas";

/** Planos para os fronts: o catálogo, o plano do usuário com o uso do mês e a escolha de assistentes. */
@Injectable()
export class PlansService {
  constructor(private readonly plans: PlanLimitsService) {}

  list(): PlanListResponse {
    return { data: AVAILABLE_PLANS.map(toPlan) };
  }

  async mine(userId: string, now = new Date()): Promise<MyPlanResponse> {
    const current = await this.plans.current(userId, now);
    if (!current) return { plan: null, subscription: null, usage: null, assistants: null };
    const { limits } = current.plan;
    const [usage, chosen] = await Promise.all([
      this.plans.usage(userId, now),
      this.plans.chosenSpecialists(userId),
    ]);
    return {
      plan: toPlan(current.plan),
      subscription: {
        status: current.status,
        currentPeriodEnd: current.currentPeriodEnd?.toISOString() ?? null,
      },
      usage: {
        month: monthKeyInSaoPaulo(now),
        aiQuestions: {
          used: usage.ai_questions,
          limit: checkFeature(limits, PlanFeature.AI_QUESTIONS).limit,
        },
        simulationRuns: {
          used: usage.simulation_runs,
          limit: checkFeature(limits, PlanFeature.SIMULATION_RUNS).limit,
        },
      },
      assistants: {
        chosen: chosen as Exclude<AssistantId, "capivara">[],
        active: activeSpecialists(limits, chosen) as Exclude<AssistantId, "capivara">[],
        limit: limits.specialists,
      },
    };
  }

  async chooseAssistants(userId: string, assistants: AssistantId[]): Promise<MyPlanResponse> {
    await this.plans.chooseSpecialists(userId, assistants);
    return this.mine(userId);
  }
}

function toPlan(plan: PlanDefinition): Plan {
  return {
    id: plan.id,
    name: plan.name,
    monthlyPriceCents: plan.monthlyPriceCents,
    support: plan.support,
    limits: plan.limits,
  };
}
