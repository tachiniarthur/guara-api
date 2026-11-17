import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { firstValueFrom, of } from "rxjs";
import { ErrorCode } from "@/common/errors";
import { memoryRateLimiter } from "./testing";
import { USER_REQUESTS_PER_MINUTE, UserRateLimitInterceptor } from "./user-rate-limit.interceptor";

function contextFor(userId?: string): ExecutionContext {
  const request = { user: userId ? { userId } : undefined };
  return {
    getType: () => "http",
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const next: CallHandler = { handle: () => of("ok") };

describe("UserRateLimitInterceptor", () => {
  it("barra a conta que passa do limite do minuto, sem afetar as outras", async () => {
    const { limiter, clock } = memoryRateLimiter();
    const interceptor = new UserRateLimitInterceptor(limiter);
    const call = (userId?: string) =>
      firstValueFrom(interceptor.intercept(contextFor(userId), next));
    for (let i = 0; i < USER_REQUESTS_PER_MINUTE; i++) await call("u1");
    await expect(call("u1")).rejects.toMatchObject({ code: ErrorCode.RATE_LIMITED });
    await expect(call("u2")).resolves.toBe("ok");
    // Passado o minuto, volta a responder.
    clock.now += 60_000;
    await expect(call("u1")).resolves.toBe("ok");
  });

  it("não conta as rotas públicas (sem usuário)", async () => {
    const { limiter } = memoryRateLimiter();
    const hit = jest.spyOn(limiter, "hit");
    const interceptor = new UserRateLimitInterceptor(limiter);
    for (let i = 0; i < USER_REQUESTS_PER_MINUTE + 5; i++) {
      await expect(firstValueFrom(interceptor.intercept(contextFor(), next))).resolves.toBe("ok");
    }
    expect(hit).not.toHaveBeenCalled();
  });
});
