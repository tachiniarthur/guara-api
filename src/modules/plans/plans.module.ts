import { Module } from "@nestjs/common";
import { PlansController } from "./plans.controller";
import { PlansService } from "./plans.service";

/** Rotas dos planos (E18). A regra fica no `PlanLimitsService` (`common/plans`). */
@Module({ controllers: [PlansController], providers: [PlansService] })
export class PlansHttpModule {}
