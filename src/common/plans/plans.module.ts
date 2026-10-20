import { Global, Module } from "@nestjs/common";
import { PlanLimitsService } from "./plan-limits.service";
import { PlanFeatureGuard } from "./requires-feature";

@Global()
@Module({
  providers: [PlanLimitsService, PlanFeatureGuard],
  exports: [PlanLimitsService, PlanFeatureGuard],
})
export class PlansModule {}
