import { Controller, Get, type ExecutionContext } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { Reflector } from "@nestjs/core";
import { AppException, ErrorCode } from "@/common/errors";
import { PlanFeature } from "./plan-feature";
import { PlanLimitsService } from "./plan-limits.service";
import { PlanFeatureGuard, REQUIRED_FEATURE_KEY, RequiresFeature } from "./requires-feature";

@Controller()
class SampleController {
  @Get()
  @RequiresFeature(PlanFeature.AI_ASSISTANT)
  chat() {}
}

function contextFor(handler: () => void, user?: { userId: string }) {
  return {
    getHandler: () => handler,
    getClass: () => SampleController,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe("@RequiresFeature e PlanFeatureGuard", () => {
  const handler = Object.getOwnPropertyDescriptor(SampleController.prototype, "chat")!
    .value as () => void;

  it("o decorator grava o recurso e liga o guard na rota", () => {
    expect(Reflect.getMetadata(REQUIRED_FEATURE_KEY, handler)).toBe("ai_assistant");
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(PlanFeatureGuard);
  });

  it("libera tudo enquanto os planos não existem", async () => {
    const plans = new PlanLimitsService();
    await expect(plans.check("u1", PlanFeature.PRICE_ALERTS)).resolves.toEqual({
      allowed: true,
      limit: null,
    });
    const guard = new PlanFeatureGuard(new Reflector(), plans);
    await expect(guard.canActivate(contextFor(handler, { userId: "u1" }))).resolves.toBe(true);
  });

  it("lança PLAN_LIMIT_REACHED quando o plano não permite", async () => {
    const plans = new PlanLimitsService();
    jest.spyOn(plans, "check").mockResolvedValue({ allowed: false, limit: 0 });
    const guard = new PlanFeatureGuard(new Reflector(), plans);
    const error = (await guard
      .canActivate(contextFor(handler, { userId: "u1" }))
      .catch((e: unknown) => e)) as AppException;
    expect(error).toBeInstanceOf(AppException);
    expect(error.code).toBe(ErrorCode.PLAN_LIMIT_REACHED);
    expect(error.details).toEqual({ feature: "ai_assistant" });
  });

  it("recusa sem usuário na requisição", async () => {
    const guard = new PlanFeatureGuard(new Reflector(), new PlanLimitsService());
    await expect(guard.canActivate(contextFor(handler))).rejects.toBeInstanceOf(AppException);
  });
});
