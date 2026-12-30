import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ErrorCode } from "@/common/errors";
import { memoryRateLimiter } from "./testing";
import {
  DailyUserLimit,
  USER_REQUESTS_PER_MINUTE,
  UserRateLimitGuard,
} from "./user-rate-limit.guard";

class Routes {
  list(this: void) {}

  @DailyUserLimit("report", 2)
  create(this: void) {}
}

function setup() {
  const { limiter, clock } = memoryRateLimiter();
  const guard = new UserRateLimitGuard(limiter, new Reflector());
  const call = (userId?: string, route: keyof Routes = "list") =>
    guard.canActivate({
      getHandler: () => Routes.prototype[route],
      switchToHttp: () => ({ getRequest: () => ({ user: userId ? { userId } : undefined }) }),
    } as unknown as ExecutionContext);
  return { limiter, clock, call };
}

describe("UserRateLimitGuard", () => {
  it("barra a conta que passa do limite do minuto, sem afetar as outras", async () => {
    const { call, clock } = setup();
    for (let i = 0; i < USER_REQUESTS_PER_MINUTE; i++) await call("u1");
    await expect(call("u1")).rejects.toMatchObject({ code: ErrorCode.RATE_LIMITED });
    await expect(call("u2")).resolves.toBe(true);
    // Passado o minuto, volta a responder.
    clock.now += 60_000;
    await expect(call("u1")).resolves.toBe(true);
  });

  it("não conta as rotas públicas (sem usuário)", async () => {
    const { call, limiter } = setup();
    const hit = jest.spyOn(limiter, "hit");
    await expect(call()).resolves.toBe(true);
    expect(hit).not.toHaveBeenCalled();
  });

  it("a rota com teto diário para no teto, sem afetar as outras rotas nem as outras contas", async () => {
    const { call, clock } = setup();
    await call("u1", "create");
    await call("u1", "create");
    clock.now += 60 * 60_000;
    await expect(call("u1", "create")).rejects.toMatchObject({ code: ErrorCode.RATE_LIMITED });
    await expect(call("u1", "list")).resolves.toBe(true);
    await expect(call("u2", "create")).resolves.toBe(true);
    clock.now += 24 * 60 * 60_000;
    await expect(call("u1", "create")).resolves.toBe(true);
  });
});
