import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import { type Observable, from, switchMap } from "rxjs";
import type { AuthenticatedRequest } from "@/common/auth";
import { type RateLimit, RateLimiter } from "./rate-limiter";

/** Pedidos por minuto de uma conta: folgado para o app (uma tela faz até ~15), barra abuso. */
export const USER_REQUESTS_PER_MINUTE = 600;

const USER_LIMIT: RateLimit = { name: "user", max: USER_REQUESTS_PER_MINUTE, windowMs: 60_000 };

/**
 * Limite de pedidos por usuário nas rotas autenticadas (429 `RATE_LIMITED`). Sem ele, uma conta
 * (ou um token vazado) dispararia sem fim as consultas pesadas (insights, sugestões, relatórios).
 * Roda depois dos guards, quando o usuário já foi lido do token; rotas públicas têm o limite por
 * IP delas. Contado no Redis (`RateLimiter`), igual para todas as instâncias.
 */
@Injectable()
export class UserRateLimitInterceptor implements NestInterceptor {
  constructor(private readonly limiter: RateLimiter) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const userId =
      context.getType() === "http"
        ? context.switchToHttp().getRequest<AuthenticatedRequest>().user?.userId
        : undefined;
    if (!userId) return next.handle();
    return from(this.limiter.hit(USER_LIMIT, userId)).pipe(switchMap(() => next.handle()));
  }
}
