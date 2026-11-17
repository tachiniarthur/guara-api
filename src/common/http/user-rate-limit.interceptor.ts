import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import type { Observable } from "rxjs";
import type { AuthenticatedRequest } from "@/common/auth";
import { WindowLimiter } from "./window-limiter";

/** Pedidos por minuto de uma conta: folgado para o app (uma tela faz até ~15), barra abuso. */
export const USER_REQUESTS_PER_MINUTE = 600;

/**
 * Limite de pedidos por usuário nas rotas autenticadas (429 `RATE_LIMITED`). Sem ele, uma conta
 * (ou um token vazado) dispararia sem fim as consultas pesadas (insights, sugestões, relatórios).
 * Roda depois dos guards, quando o usuário já foi lido do token; rotas públicas têm o limite por
 * IP delas. Na memória do processo, como o `WindowLimiter` das rotas públicas.
 */
@Injectable()
export class UserRateLimitInterceptor implements NestInterceptor {
  private readonly limiter = new WindowLimiter(USER_REQUESTS_PER_MINUTE, 60_000);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() === "http") {
      const userId = context.switchToHttp().getRequest<AuthenticatedRequest>().user?.userId;
      if (userId) this.limiter.hit(userId);
    }
    return next.handle();
  }
}
