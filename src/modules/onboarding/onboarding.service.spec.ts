import { AppException } from "@/common/errors";
import type { Database, Tx } from "@/infra/database";
import type { OnboardingStepRow } from "./onboarding.repository";
import { OnboardingService } from "./onboarding.service";

const USER_ID = "8f9b6c1e-2d3a-4b5c-9d8e-7f6a5b4c3d2e";
const TX = { fake: "tx" } as unknown as Tx;
const NOW = new Date("2026-10-20T12:00:00.000Z");

function row(step: string, status: string): OnboardingStepRow {
  return { userId: USER_ID, step, status, createdAt: NOW, updatedAt: NOW };
}

function setup(rows: OnboardingStepRow[] = []) {
  const database = {
    withUser: jest.fn((_userId: string, fn: (tx: Tx) => Promise<unknown>) => fn(TX)),
  };
  const repository = {
    listSteps: jest.fn().mockResolvedValue(rows),
    findStep: jest.fn((_tx: Tx, _userId: string, step: string) =>
      Promise.resolve(rows.find((item) => item.step === step) ?? null),
    ),
    upsertStep: jest.fn().mockResolvedValue(undefined),
  };
  const service = new OnboardingService(database as unknown as Database, repository);
  return { service, repository };
}

const issueCode = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppException);
    return ((error as AppException).details as { issues: { code: string }[] }).issues[0]!.code;
  }
  throw new Error("deveria lançar");
};

describe("OnboardingService", () => {
  it("etapas sem linha estão pendentes e o onboarding não terminou", async () => {
    const { service } = setup([row("assistants_and_channels", "skipped")]);
    await expect(service.getState(USER_ID)).resolves.toEqual({
      steps: [
        { step: "bank_connection", status: "pending", updatedAt: null },
        { step: "investor_profile", status: "pending", updatedAt: null },
        { step: "assistants_and_channels", status: "skipped", updatedAt: NOW.toISOString() },
      ],
      finished: false,
    });
  });

  it("termina quando nenhuma etapa está pendente", async () => {
    const { service } = setup([
      row("bank_connection", "skipped"),
      row("investor_profile", "completed"),
      row("assistants_and_channels", "completed"),
    ]);
    expect((await service.getState(USER_ID)).finished).toBe(true);
  });

  it("conectar bancos só pode ser pulada", async () => {
    const { service, repository } = setup();
    expect(
      await issueCode(service.updateStep(USER_ID, "bank_connection", { status: "completed" })),
    ).toBe("step_not_completable");
    await service.updateStep(USER_ID, "bank_connection", { status: "skipped" });
    expect(repository.upsertStep).toHaveBeenCalledWith(TX, USER_ID, "bank_connection", "skipped");
  });

  it("perfil de investidor não é concluído pela rota", async () => {
    const { service } = setup();
    expect(
      await issueCode(service.updateStep(USER_ID, "investor_profile", { status: "completed" })),
    ).toBe("step_not_completable");
  });

  it("etapa concluída não volta a ser pulada; repetir o status não grava", async () => {
    const { service, repository } = setup([row("assistants_and_channels", "completed")]);
    expect(
      await issueCode(
        service.updateStep(USER_ID, "assistants_and_channels", { status: "skipped" }),
      ),
    ).toBe("step_already_completed");
    await service.updateStep(USER_ID, "assistants_and_channels", { status: "completed" });
    expect(repository.upsertStep).not.toHaveBeenCalled();
  });

  it("etapa pulada pode ser concluída depois", async () => {
    const { service, repository } = setup([row("assistants_and_channels", "skipped")]);
    await service.updateStep(USER_ID, "assistants_and_channels", { status: "completed" });
    expect(repository.upsertStep).toHaveBeenCalledWith(
      TX,
      USER_ID,
      "assistants_and_channels",
      "completed",
    );
  });
});
