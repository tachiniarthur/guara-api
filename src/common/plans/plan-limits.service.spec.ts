import { ErrorCode } from "@/common/errors";
import type { Database } from "@/infra/database";
import type { SpecialistId } from "@/shared/ai";
import type { PlanId } from "@/shared/plans";
import { PlanFeature } from "./plan-feature";
import { PlanLimitsService, checkFeature } from "./plan-limits.service";
import type { PlanSubscriptionRow, PlansRepository } from "./plans.repository";
import { PLANS } from "@/shared/plans";

const NOW = new Date("2026-10-27T15:00:00Z");

function serviceWith(row: Partial<PlanSubscriptionRow> | null, increment: number | null = 1) {
  const repository = {
    findSubscription: jest.fn().mockResolvedValue(
      row && {
        userId: "u1",
        planId: "basic" as PlanId,
        status: "active",
        source: "dev",
        currentPeriodEnd: null,
        billingPeriod: "monthly",
        pendingBillingPeriod: null,
        startedAt: NOW,
        endsAt: null,
        createdAt: NOW,
        updatedAt: NOW,
        ...row,
      },
    ),
    increment: jest.fn().mockResolvedValue(increment),
    listAssistants: jest.fn().mockResolvedValue([]),
    replaceAssistants: jest.fn().mockResolvedValue(undefined),
  };
  const database = { withUser: (_: string, fn: (tx: unknown) => unknown) => fn({}) };
  const service = new PlanLimitsService(
    database as unknown as Database,
    repository as unknown as PlansRepository,
  );
  return { service, repository };
}

describe("PlanLimitsService", () => {
  it("sem assinatura ou com o período vencido não há plano", async () => {
    await expect(serviceWith(null).service.current("u1", NOW)).resolves.toBeNull();
    const expired = serviceWith({ status: "canceled", currentPeriodEnd: NOW });
    await expect(expired.service.current("u1", NOW)).resolves.toBeNull();
    await expect(expired.service.limits("u1", NOW)).rejects.toMatchObject({
      code: ErrorCode.SUBSCRIPTION_REQUIRED,
    });
  });

  it("cancelada vale até o fim do período", async () => {
    const { service } = serviceWith({
      planId: "plus",
      status: "canceled",
      source: "app_store",
      currentPeriodEnd: new Date("2026-11-01T00:00:00Z"),
    });
    await expect(service.current("u1", NOW)).resolves.toMatchObject({
      plan: { id: "plus" },
      status: "canceled",
    });
  });

  it("o limite de perguntas recomeça no dia 1, no fuso de São Paulo (igual no mensal e no anual)", async () => {
    for (const billingPeriod of ["monthly", "annual"]) {
      const { service, repository } = serviceWith({ planId: "basic", billingPeriod }, 1);
      // 31/10 às 23:59 em São Paulo (02:59 do dia 1 em UTC) ainda conta em outubro…
      await service.consume("u1", PlanFeature.AI_QUESTIONS, new Date("2026-11-01T02:59:00Z"));
      // …e à meia-noite de 01/11 em São Paulo já é um mês novo, contado do zero.
      await service.consume("u1", PlanFeature.AI_QUESTIONS, new Date("2026-11-01T03:00:00Z"));
      const months = (repository.increment.mock.calls as unknown[][]).map((call) => call[2]);
      expect(months).toEqual(["2026-10-01", "2026-11-01"]);
    }
  });

  it("conta o uso do mês e recusa no limite, com o limite no erro", async () => {
    const ok = serviceWith({ planId: "basic" }, 5);
    await expect(ok.service.consume("u1", PlanFeature.AI_QUESTIONS, NOW)).resolves.toEqual({
      used: 5,
      limit: 20,
    });
    expect(ok.repository.increment).toHaveBeenCalledWith(
      {},
      "u1",
      "2026-10-01",
      "ai_questions",
      20,
    );

    const full = serviceWith({ planId: "basic" }, null);
    await expect(
      full.service.consume("u1", PlanFeature.SIMULATION_RUNS, NOW),
    ).rejects.toMatchObject({
      code: ErrorCode.PLAN_LIMIT_REACHED,
      details: { feature: "simulation_runs", limit: 1 },
    });
  });

  it("mês fora do plano: reports no Básico, history no Plus", async () => {
    await expect(
      serviceWith({ planId: "basic" }).service.assertMonth("u1", "2026-09", NOW),
    ).rejects.toMatchObject({ details: { feature: "reports" } });
    await expect(
      serviceWith({ planId: "plus" }).service.assertMonth("u1", "2025-10", NOW),
    ).rejects.toMatchObject({ details: { feature: "history", limit: 12 } });
    await expect(
      serviceWith({ planId: "plus" }).service.assertMonth("u1", "2025-11", NOW),
    ).resolves.toBeUndefined();
    await expect(serviceWith({ planId: "basic" }).service.historyStart("u1", NOW)).resolves.toBe(
      "2026-08-01",
    );
  });

  it("escolha de assistentes: no máximo o do plano, a Capivara conta", async () => {
    const { service, repository } = serviceWith({ planId: "basic" });
    await service.chooseSpecialists("u1", ["onca", "pacu"]);
    expect(repository.replaceAssistants).toHaveBeenCalledWith({}, "u1", ["onca", "pacu"]);
    await expect(
      service.chooseSpecialists("u1", ["onca", "pacu", "tamandua"]),
    ).rejects.toMatchObject({ details: { feature: "assistants", limit: 2 } });
    // A Capivara agora é escolhida como os outros; id desconhecido é recusado.
    await service.chooseSpecialists("u1", ["capivara", "onca"]);
    expect(repository.replaceAssistants).toHaveBeenLastCalledWith({}, "u1", ["capivara", "onca"]);
    await expect(service.chooseSpecialists("u1", ["jacare" as SpecialistId])).rejects.toMatchObject(
      {
        code: ErrorCode.VALIDATION_ERROR,
      },
    );
  });

  it("o que cada recurso libera no Básico", () => {
    const basic = PLANS.basic.limits;
    expect(checkFeature(basic, PlanFeature.EXPORTS).allowed).toBe(false);
    expect(checkFeature(basic, PlanFeature.GOALS).allowed).toBe(false);
    expect(checkFeature(basic, PlanFeature.ASSET_PAGE).allowed).toBe(false);
    expect(checkFeature(basic, PlanFeature.BUDGETS)).toEqual({ allowed: true, limit: 2 });
    expect(checkFeature(PLANS.pro.limits, PlanFeature.PRICE_ALERTS)).toEqual({
      allowed: true,
      limit: null,
    });
  });
});
