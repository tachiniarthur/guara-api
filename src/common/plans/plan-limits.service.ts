import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import type { PlanFeature } from "./plan-feature";

export interface PlanCheckResult {
  allowed: boolean;
  /** Limite numérico do recurso no plano, quando houver. `null` = sem limite ou não se aplica. */
  limit: number | null;
}

/**
 * Ponto único de decisão sobre planos. Por enquanto libera tudo, porque os planos ainda não
 * estão definidos. Quando estiverem, a regra entra aqui (e só aqui).
 */
@Injectable()
export class PlanLimitsService {
  check(_userId: string, _feature: PlanFeature): Promise<PlanCheckResult> {
    return Promise.resolve({ allowed: true, limit: null });
  }

  /** Lança PLAN_LIMIT_REACHED se o usuário não puder usar o recurso. */
  async assert(userId: string, feature: PlanFeature): Promise<void> {
    const result = await this.check(userId, feature);
    if (!result.allowed) throw AppException.planLimitReached(feature);
  }
}
