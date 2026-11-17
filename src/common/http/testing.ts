import type { CacheService } from "@/infra/cache";
import { RateLimiter } from "./rate-limiter";

/**
 * `RateLimiter` para testes unitários: conta na memória, com um relógio que o teste avança
 * (`clock.now`, em ms), no lugar do Redis.
 */
export function memoryRateLimiter(clock = { now: 0 }) {
  const windows = new Map<string, { count: number; resetAt: number }>();
  const cache = {
    countInWindow: (key: string, windowMs: number) => {
      const entry = windows.get(key);
      if (!entry || entry.resetAt <= clock.now) {
        windows.set(key, { count: 1, resetAt: clock.now + windowMs });
        return Promise.resolve(1);
      }
      entry.count += 1;
      return Promise.resolve(entry.count);
    },
  } as unknown as CacheService;
  return { limiter: new RateLimiter(cache), clock };
}
