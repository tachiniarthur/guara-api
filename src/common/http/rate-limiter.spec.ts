import { ErrorCode } from "@/common/errors";
import type { CacheService } from "@/infra/cache";
import { RateLimiter } from "./rate-limiter";

const LIMIT = { name: "teste", max: 2, windowMs: 60_000 };

describe("RateLimiter", () => {
  it("conta no Redis por limite e chave, e barra ao passar do máximo", async () => {
    const counts = new Map<string, number>();
    const countInWindow = jest.fn((key: string) => {
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return Promise.resolve(counts.get(key)!);
    });
    const limiter = new RateLimiter({ countInWindow } as unknown as CacheService);
    await limiter.hit(LIMIT, "a");
    await limiter.hit(LIMIT, "a");
    await expect(limiter.hit(LIMIT, "a")).rejects.toMatchObject({ code: ErrorCode.RATE_LIMITED });
    await expect(limiter.hit(LIMIT, "b")).resolves.toBeUndefined();
    expect(countInWindow).toHaveBeenCalledWith("rl:teste:a", 60_000);
  });

  it("com o Redis fora, continua limitando na memória (não libera tudo)", async () => {
    const countInWindow = jest.fn(() => Promise.reject(new Error("sem conexão")));
    const limiter = new RateLimiter({ countInWindow } as unknown as CacheService);
    await limiter.hit(LIMIT, "a");
    await limiter.hit(LIMIT, "a");
    await expect(limiter.hit(LIMIT, "a")).rejects.toMatchObject({ code: ErrorCode.RATE_LIMITED });
  });
});
