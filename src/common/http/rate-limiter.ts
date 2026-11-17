import { Injectable, Logger } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { CacheService } from "@/infra/cache";
import { WindowLimiter } from "./window-limiter";

/** Um limite: até `max` pedidos por chave a cada `windowMs`. `name` separa os contadores. */
export interface RateLimit {
  name: string;
  max: number;
  windowMs: number;
}

/** De quanto em quanto tempo avisar, no log, que o Redis falhou e o limite está na memória. */
const FALLBACK_WARN_MS = 60_000;

/**
 * Limite de pedidos contado no Redis: vale para todas as instâncias da API (na memória, cada uma
 * contaria só os próprios pedidos e o limite real seria multiplicado). Se o Redis falhar, conta
 * na memória do processo até ele voltar, em vez de liberar tudo. A chave nunca leva dado pessoal
 * em claro (use o id da conta, o IP ou um `blindIndex`).
 */
@Injectable()
export class RateLimiter {
  private readonly logger = new Logger(RateLimiter.name);
  private readonly local = new Map<string, WindowLimiter>();
  private warnedAt = -Infinity;

  constructor(private readonly cache: CacheService) {}

  /** Conta um pedido e lança `RATE_LIMITED` (429) ao passar do máximo da janela. */
  async hit(limit: RateLimit, key: string): Promise<void> {
    let count: number;
    try {
      count = await this.cache.countInWindow(`rl:${limit.name}:${key}`, limit.windowMs);
    } catch (error) {
      this.warn(error);
      return this.fallback(limit).hit(key);
    }
    if (count > limit.max) throw AppException.rateLimited();
  }

  private fallback(limit: RateLimit): WindowLimiter {
    let limiter = this.local.get(limit.name);
    if (!limiter) {
      limiter = new WindowLimiter(limit.max, limit.windowMs);
      this.local.set(limit.name, limiter);
    }
    return limiter;
  }

  private warn(error: unknown) {
    const now = Date.now();
    if (now - this.warnedAt < FALLBACK_WARN_MS) return;
    this.warnedAt = now;
    this.logger.warn({ err: error }, "Redis indisponível: limite de pedidos na memória");
  }
}
