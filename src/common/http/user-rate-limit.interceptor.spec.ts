import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { of } from "rxjs";
import { AppException, ErrorCode } from "@/common/errors";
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
  it("barra a conta que passa do limite do minuto, sem afetar as outras", () => {
    const interceptor = new UserRateLimitInterceptor();
    for (let i = 0; i < USER_REQUESTS_PER_MINUTE; i++) {
      interceptor.intercept(contextFor("u1"), next);
    }
    let error: unknown;
    try {
      interceptor.intercept(contextFor("u1"), next);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(AppException);
    expect((error as AppException).code).toBe(ErrorCode.RATE_LIMITED);
    expect(() => interceptor.intercept(contextFor("u2"), next)).not.toThrow();
  });

  it("não conta as rotas públicas (sem usuário)", () => {
    const interceptor = new UserRateLimitInterceptor();
    for (let i = 0; i < USER_REQUESTS_PER_MINUTE + 5; i++) {
      expect(() => interceptor.intercept(contextFor(), next)).not.toThrow();
    }
  });
});
