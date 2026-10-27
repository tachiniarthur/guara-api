import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ActivePlanGuard } from "./active-plan.guard";
import { PlanLimitsService } from "./plan-limits.service";
import { PlansRepository } from "./plans.repository";
import { PlanFeatureGuard } from "./requires-feature";

/**
 * Planos (E18). Importado depois do `AuthModule`: o `ActivePlanGuard` global roda depois do
 * guard de JWT, com o usuário já na requisição.
 */
@Global()
@Module({
  providers: [
    PlanLimitsService,
    PlansRepository,
    PlanFeatureGuard,
    { provide: APP_GUARD, useClass: ActivePlanGuard },
  ],
  exports: [PlanLimitsService, PlanFeatureGuard],
})
export class PlansModule {}
