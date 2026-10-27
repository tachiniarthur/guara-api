import { type CanActivate, type ExecutionContext, Injectable, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { type AuthenticatedRequest, IS_PUBLIC_KEY } from "@/common/auth";
import { AppException } from "@/common/errors";
import { PlanLimitsService } from "./plan-limits.service";

export const WITHOUT_PLAN_KEY = "plans:withoutPlan";

/**
 * Libera a rota para quem ainda não tem plano: perfil, planos, aparelhos, avisos, onboarding e
 * exclusão da conta.
 */
export const WithoutPlan = (): MethodDecorator & ClassDecorator =>
  SetMetadata(WITHOUT_PLAN_KEY, true);

/**
 * Guard global, depois do de JWT: todos os planos são pagos, então sem plano em vigor a rota
 * responde 402 `SUBSCRIPTION_REQUIRED`, exceto as `@Public()` e as `@WithoutPlan()`.
 */
@Injectable()
export class ActivePlanGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly plans: PlanLimitsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
    if (this.reflector.getAllAndOverride<boolean>(WITHOUT_PLAN_KEY, targets)) return true;

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user) throw AppException.unauthorized();
    if (!(await this.plans.current(user.userId))) throw AppException.subscriptionRequired();
    return true;
  }
}
