import { type ExecutionContext, createParamDecorator } from "@nestjs/common";
import { AppException } from "@/common/errors";
import type { AuthenticatedRequest } from "./auth-user";

/**
 * Devolve o `userId` do token da sessão. É a única fonte de userId da API: nunca aceite
 * userId por parâmetro, query ou body.
 */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!request.user) {
    // Só acontece se a rota for @Public() e mesmo assim usar @CurrentUser().
    throw AppException.unauthorized();
  }
  return request.user.userId;
});
