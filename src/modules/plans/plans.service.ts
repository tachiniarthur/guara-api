import { Inject, Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import {
  BILLING_GATEWAY,
  type BillingGateway,
  PlanFeature,
  PlanLimitsService,
  checkFeature,
} from "@/common/plans";
import { AppConfig } from "@/config";
import type { SpecialistId } from "@/shared/ai";
import { monthKeyInSaoPaulo } from "@/shared/dates";
import {
  AVAILABLE_PLANS,
  type BillingPeriod,
  type PlanDefinition,
  type PlanId,
  activeSpecialists,
  planPricing,
} from "@/shared/plans";
import type { MyPlanResponse, Plan, PlanListResponse } from "@/shared/schemas";

/** Planos para os fronts: o catálogo, o plano do usuário com o uso do mês e a escolha de assistentes. */
@Injectable()
export class PlansService {
  constructor(
    private readonly plans: PlanLimitsService,
    private readonly config: AppConfig,
    @Inject(BILLING_GATEWAY) private readonly billing: BillingGateway,
  ) {}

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
        billingPeriod: current.billingPeriod,
        pendingBillingPeriod: current.pendingBillingPeriod,
        startedAt: current.startedAt.toISOString(),
        currentPeriodEnd: current.currentPeriodEnd?.toISOString() ?? null,
        endsAt: current.endsAt?.toISOString() ?? null,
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
        chosen,
        active: activeSpecialists(limits, chosen),
        limit: limits.specialists,
      },
    };
  }

  /**
   * Ambiente de teste: ativa o plano escolhido sem pagamento. Desligado (403) sem
   * `ALLOW_PLAN_SELF_SERVICE`, como em produção, onde o plano vem da compra pela loja.
   */
  async activate(
    userId: string,
    planId: PlanId,
    billingPeriod: BillingPeriod,
  ): Promise<MyPlanResponse> {
    this.assertSelfService();
    await this.billing.subscribe(userId, planId, billingPeriod);
    return this.mine(userId);
  }

  /**
   * Troca entre mensal e anual. Sem plano em vigor: `SUBSCRIPTION_REQUIRED`. Hoje (sem
   * cobrança) vale na hora; com a loja, o gateway agenda para a próxima renovação.
   */
  async changeBillingPeriod(userId: string, billingPeriod: BillingPeriod): Promise<MyPlanResponse> {
    this.assertSelfService();
    const current = await this.plans.current(userId);
    if (!current) throw AppException.subscriptionRequired();
    if (current.billingPeriod !== billingPeriod || current.pendingBillingPeriod !== null) {
      await this.billing.changeBillingPeriod(userId, billingPeriod);
    }
    return this.mine(userId);
  }

  /** Assinar e trocar o período por aqui só no ambiente de teste (sem pagamento). */
  private assertSelfService(): void {
    if (!this.config.get("ALLOW_PLAN_SELF_SERVICE")) {
      throw AppException.forbidden("A assinatura ainda não pode ser feita por aqui.");
    }
  }

  async chooseAssistants(userId: string, assistants: SpecialistId[]): Promise<MyPlanResponse> {
    await this.plans.chooseSpecialists(userId, assistants);
    return this.mine(userId);
  }
}

function toPlan(plan: PlanDefinition): Plan {
  return {
    id: plan.id,
    name: plan.name,
    monthlyPriceCents: plan.monthlyPriceCents,
    annualPriceCents: plan.annualPriceCents,
    pricing: planPricing(plan),
    support: plan.support,
    limits: plan.limits,
  };
}
