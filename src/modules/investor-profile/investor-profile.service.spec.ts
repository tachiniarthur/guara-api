import type { Database, Tx } from "@/infra/database";
import type { OnboardingService } from "@/modules/onboarding/onboarding.service";
import { INVESTOR_QUESTIONNAIRE as Q } from "@/shared/investor-profile";
import type { AssessmentRow } from "./investor-profile.repository";
import { InvestorProfileService } from "./investor-profile.service";

const USER_ID = "8f9b6c1e-2d3a-4b5c-9d8e-7f6a5b4c3d2e";
const TX = { fake: "tx" } as unknown as Tx;
const NOW = new Date("2026-10-20T12:00:00.000Z");
const lowest = Object.fromEntries(Q.questions.map((q) => [q.id, q.options[0]!.id]));

function setup() {
  const database = {
    withUser: jest.fn((_userId: string, fn: (tx: Tx) => Promise<unknown>) => fn(TX)),
  };
  const repository = {
    insert: jest.fn((_tx: Tx, values: Omit<AssessmentRow, "id" | "createdAt">) =>
      Promise.resolve({ ...values, id: "3f0c2a8e-1b4d-4c6e-8f9a-0b1c2d3e4f50", createdAt: NOW }),
    ),
    findLatest: jest.fn(),
  };
  const onboarding = { completeStep: jest.fn().mockResolvedValue(undefined) };
  const service = new InvestorProfileService(
    database as unknown as Database,
    repository,
    onboarding as unknown as OnboardingService,
  );
  return { service, repository, onboarding };
}

describe("InvestorProfileService", () => {
  it("o questionário não expõe os pontos das opções", () => {
    const { service } = setup();
    const questionnaire = service.getQuestionnaire();
    expect(questionnaire.provisional).toBe(true);
    expect(JSON.stringify(questionnaire)).not.toContain("points");
    expect(questionnaire.profiles.map((p) => p.profile)).toEqual([
      "conservative",
      "moderate",
      "aggressive",
    ]);
  });

  it("grava o envio com a alocação-alvo e conclui a etapa na mesma transação", async () => {
    const { service, repository, onboarding } = setup();

    const result = await service.submit(USER_ID, {
      questionnaireVersion: Q.version,
      answers: lowest,
    });

    expect(repository.insert).toHaveBeenCalledWith(
      TX,
      expect.objectContaining({
        userId: USER_ID,
        profile: "conservative",
        score: 6,
        targetFixedIncomePct: Q.targetAllocations.conservative.fixed_income,
      }),
    );
    expect(onboarding.completeStep).toHaveBeenCalledWith(TX, USER_ID, "investor_profile");
    expect(result).toMatchObject({ profile: "conservative", label: "Conservador" });
    expect(result.targetAllocation.map((item) => item.assetClass)).toEqual([
      "fixed_income",
      "equities",
      "real_estate",
      "alternatives",
    ]);
  });

  it("perfil atual é null quando o usuário nunca respondeu", async () => {
    const { service, repository } = setup();
    repository.findLatest.mockResolvedValue(null);
    await expect(service.getCurrent(USER_ID)).resolves.toEqual({ profile: null });
    await expect(service.getCurrentTarget(TX, USER_ID)).resolves.toBeNull();
  });
});
