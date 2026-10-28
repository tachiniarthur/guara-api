import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import { SPECIALIST_IDS, type SpecialistId } from "@/shared/ai";
import { monthKeyInSaoPaulo } from "@/shared/dates";
import {
  type BillingPeriod,
  PLANS,
  type PlanDefinition,
  type PlanId,
  type PlanLimits,
  activeSpecialists,
  blockedMonthReason,
  historyStartMonth,
} from "@/shared/plans";
import { PlanFeature } from "./plan-feature";
import { type PlanCounter, PlansRepository } from "./plans.repository";

export interface PlanCheckResult {
  allowed: boolean;
  /** Limite numérico do recurso no plano, quando houver. `null` = sem limite ou não se aplica. */
  limit: number | null;
}

/** O plano em vigor do usuário. */
export interface CurrentPlan {
  plan: PlanDefinition;
  status: "active" | "canceled";
  source: string;
  currentPeriodEnd: Date | null;
  billingPeriod: BillingPeriod;
  pendingBillingPeriod: BillingPeriod | null;
  startedAt: Date;
  endsAt: Date | null;
}

/** Contador do plano por recurso. */
const COUNTERS = {
  [PlanFeature.AI_QUESTIONS]: "ai_questions",
  [PlanFeature.SIMULATION_RUNS]: "simulation_runs",
} as const satisfies Partial<Record<PlanFeature, PlanCounter>>;

/**
 * Ponto único de decisão sobre planos (E18): quem tem plano em vigor, o que cada um libera e os
 * contadores do mês. Sem plano em vigor, tudo aqui lança `SUBSCRIPTION_REQUIRED` (o guard
 * global já barra antes, menos nas rotas `@WithoutPlan()`).
 */
@Injectable()
export class PlanLimitsService {
  constructor(
    private readonly database: Database,
    private readonly repository: PlansRepository,
  ) {}

  /** O plano em vigor; `null` sem assinatura ou com o período vencido. */
  async current(userId: string, now = new Date()): Promise<CurrentPlan | null> {
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.findSubscription(tx, userId),
    );
    if (!row) return null;
    if (row.currentPeriodEnd !== null && row.currentPeriodEnd <= now) return null;
    return {
      plan: PLANS[row.planId as PlanId],
      status: row.status as CurrentPlan["status"],
      source: row.source,
      currentPeriodEnd: row.currentPeriodEnd,
      billingPeriod: row.billingPeriod as BillingPeriod,
      pendingBillingPeriod: row.pendingBillingPeriod as BillingPeriod | null,
      startedAt: row.startedAt,
      endsAt: row.endsAt,
    };
  }

  /** Os limites do plano em vigor (sem plano: `SUBSCRIPTION_REQUIRED`). */
  async limits(userId: string, now = new Date()): Promise<PlanLimits> {
    const current = await this.current(userId, now);
    if (!current) throw AppException.subscriptionRequired();
    return current.plan.limits;
  }

  async check(userId: string, feature: PlanFeature): Promise<PlanCheckResult> {
    return checkFeature(await this.limits(userId), feature);
  }

  /** Lança PLAN_LIMIT_REACHED se o plano não incluir o recurso. */
  async assert(userId: string, feature: PlanFeature): Promise<void> {
    const result = await this.check(userId, feature);
    if (!result.allowed) throw AppException.planLimitReached(feature);
  }

  /**
   * Confere se o plano mostra o mês (`YYYY-MM`) do relatório ou dos lançamentos: o Básico só
   * o atual; o Plus, os últimos 12 meses.
   */
  async assertMonth(userId: string, month: string, now = new Date()): Promise<void> {
    const limits = await this.limits(userId, now);
    const reason = blockedMonthReason(limits, month, monthKeyInSaoPaulo(now));
    if (reason === "reports") throw AppException.planLimitReached(PlanFeature.REPORTS);
    if (reason === "history") {
      throw AppException.planLimitReached(PlanFeature.HISTORY, limits.historyMonths);
    }
  }

  /**
   * Primeiro dia (`YYYY-MM-DD`) de lançamentos que o plano mostra; `null` = histórico completo.
   * Quem lista corta o período por ele (pedir antes não é erro: vem só o que o plano mostra).
   */
  async historyStart(userId: string, now = new Date()): Promise<string | null> {
    const start = historyStartMonth(await this.limits(userId, now), monthKeyInSaoPaulo(now));
    return start === null ? null : `${start}-01`;
  }

  /**
   * Conta um uso do mês (pergunta ao chat, simulação). No limite, lança PLAN_LIMIT_REACHED sem
   * contar. Devolve o total do mês depois deste uso.
   */
  async consume(
    userId: string,
    feature: keyof typeof COUNTERS,
    now = new Date(),
  ): Promise<{ used: number; limit: number | null }> {
    const { limit } = checkFeature(await this.limits(userId, now), feature);
    const used = await this.database.withUser(userId, (tx) =>
      this.repository.increment(tx, userId, monthStart(now), COUNTERS[feature], limit),
    );
    if (used === null) throw AppException.planLimitReached(feature, limit);
    return { used, limit };
  }

  /** Usos do mês por contador (zero quando ainda não usou). */
  async usage(userId: string, now = new Date()): Promise<Record<PlanCounter, number>> {
    const used = await this.database.withUser(userId, (tx) =>
      this.repository.usage(tx, userId, monthStart(now)),
    );
    return {
      ai_questions: used.get("ai_questions") ?? 0,
      simulation_runs: used.get("simulation_runs") ?? 0,
    };
  }

  /** Os especialistas escolhidos (todos guardados, mesmo além do limite do plano atual). */
  chosenSpecialists(userId: string): Promise<SpecialistId[]> {
    return this.database.withUser(userId, (tx) => this.repository.listAssistants(tx, userId));
  }

  /** Os especialistas que atendem o usuário agora. */
  async activeSpecialists(userId: string, now = new Date()): Promise<SpecialistId[]> {
    const [limits, chosen] = await Promise.all([
      this.limits(userId, now),
      this.chosenSpecialists(userId),
    ]);
    return activeSpecialists(limits, chosen);
  }

  /** Troca a escolha de especialistas. Mais do que o plano permite: PLAN_LIMIT_REACHED. */
  async chooseSpecialists(userId: string, ids: SpecialistId[]): Promise<void> {
    const unique = [...new Set(ids)];
    const unknown = unique.filter((id) => !(SPECIALIST_IDS as readonly string[]).includes(id));
    if (unknown.length > 0) {
      const message = "Assistente desconhecido.";
      throw AppException.validation(message, [{ path: "assistants", code: "custom", message }]);
    }
    const { limit } = await this.check(userId, PlanFeature.ASSISTANTS);
    if (limit !== null && unique.length > limit) {
      throw AppException.planLimitReached(PlanFeature.ASSISTANTS, limit);
    }
    await this.database.withUser(userId, (tx) =>
      this.repository.replaceAssistants(tx, userId, unique),
    );
  }
}

/** O que o plano libera de cada recurso. */
export function checkFeature(limits: PlanLimits, feature: PlanFeature): PlanCheckResult {
  switch (feature) {
    case PlanFeature.AI_ASSISTANT:
    case PlanFeature.AI_QUESTIONS:
      return { allowed: true, limit: limits.aiQuestionsPerMonth };
    case PlanFeature.ASSISTANTS:
      return { allowed: true, limit: limits.specialists };
    case PlanFeature.OPEN_FINANCE_CONNECTIONS:
      return { allowed: true, limit: limits.bankConnections };
    case PlanFeature.BUDGETS:
      return { allowed: true, limit: limits.budgets };
    case PlanFeature.PRICE_ALERTS:
      return { allowed: true, limit: limits.priceAlerts };
    case PlanFeature.HISTORY:
      return { allowed: true, limit: limits.historyMonths };
    case PlanFeature.REPORTS:
      return { allowed: true, limit: null };
    case PlanFeature.EXPORTS:
      return { allowed: limits.exports, limit: null };
    case PlanFeature.SIMULATION_RUNS:
      return { allowed: true, limit: limits.simulationRunsPerMonth };
    case PlanFeature.GOALS:
    case PlanFeature.SAVED_SIMULATIONS:
      return { allowed: limits.goals, limit: null };
    case PlanFeature.ASSET_PAGE:
      return { allowed: limits.assetPage, limit: null };
  }
}

/** Primeiro dia do mês de São Paulo (`YYYY-MM-01`). */
const monthStart = (now: Date) => `${monthKeyInSaoPaulo(now)}-01`;
