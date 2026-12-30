import { type CanActivate, type ExecutionContext, Injectable, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { AuthenticatedRequest } from "@/common/auth";
import { type RateLimit, RateLimiter } from "./rate-limiter";

/** Pedidos por minuto de uma conta: folgado para o app (uma tela faz até ~15), barra abuso. */
export const USER_REQUESTS_PER_MINUTE = 600;

const USER_LIMIT: RateLimit = { name: "user", max: USER_REQUESTS_PER_MINUTE, windowMs: 60_000 };
const ROUTE_LIMIT_KEY = "http:userRouteLimit";
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Teto diário de uma rota por conta, para o que custa caro ou grava uma linha nova a cada pedido
 * (gerar relatório, registrar movimentação). `name` separa os contadores.
 */
export const DailyUserLimit = (name: string, max: number): MethodDecorator =>
  SetMetadata(ROUTE_LIMIT_KEY, { name: `day-${name}`, max, windowMs: DAY_MS } satisfies RateLimit);

/**
 * Limite de pedidos por usuário nas rotas autenticadas (429 `RATE_LIMITED`). Sem ele, uma conta
 * (ou um token vazado) dispararia sem fim as consultas pesadas (insights, sugestões, relatórios).
 * Guard global entre o de JWT, que diz quem é o usuário, e o de plano, que já consulta o banco;
 * rotas públicas têm o limite por IP delas. Contado no Redis (`RateLimiter`), igual para todas as
 * instâncias.
 */
@Injectable()
export class UserRateLimitGuard implements CanActivate {
  constructor(
    private readonly limiter: RateLimiter,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user) return true;
    await this.limiter.hit(USER_LIMIT, user.userId);
    const routeLimit = this.reflector.get<RateLimit | undefined>(
      ROUTE_LIMIT_KEY,
      context.getHandler(),
    );
    if (routeLimit) await this.limiter.hit(routeLimit, user.userId);
    return true;
  }
}
