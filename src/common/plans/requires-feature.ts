import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
  applyDecorators,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { AuthenticatedRequest } from "@/common/auth";
import { AppException } from "@/common/errors";
import type { PlanFeature } from "./plan-feature";
import { PlanLimitsService } from "./plan-limits.service";

export const REQUIRED_FEATURE_KEY = "plans:requiredFeature";

@Injectable()
export class PlanFeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly plans: PlanLimitsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<PlanFeature | undefined>(
      REQUIRED_FEATURE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!feature) return true;

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user) throw AppException.unauthorized();

    await this.plans.assert(user.userId, feature);
    return true;
  }
}

/**
 * Exige que o plano do usuário inclua o recurso. O guard é aplicado na própria rota, então
 * roda depois do guard global de JWT (o usuário já está na requisição).
 */
export const RequiresFeature = (feature: PlanFeature): MethodDecorator & ClassDecorator =>
  applyDecorators(SetMetadata(REQUIRED_FEATURE_KEY, feature), UseGuards(PlanFeatureGuard));
