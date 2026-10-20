import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database, type Tx } from "@/infra/database";
import {
  ONBOARDING_STEPS,
  type OnboardingResponse,
  type OnboardingStep,
  type OnboardingStepStatus,
  type UpdateOnboardingStepRequest,
} from "@/shared/schemas";
import { OnboardingRepository } from "./onboarding.repository";

/** Mensagens de quando a etapa não pode ir para o status pedido pela rota. */
const CANNOT_COMPLETE: Partial<Record<OnboardingStep, string>> = {
  bank_connection:
    "A conexão com bancos ainda não está disponível. Você pode pular esta etapa por enquanto.",
  investor_profile: "Responda o questionário de perfil de investidor para concluir esta etapa.",
};

/** Estado do onboarding. Único export do módulo. */
@Injectable()
export class OnboardingService {
  constructor(
    private readonly database: Database,
    private readonly repository: OnboardingRepository,
  ) {}

  getState(userId: string): Promise<OnboardingResponse> {
    return this.database.withUser(userId, (tx) => this.loadState(tx, userId));
  }

  /**
   * Conclui ou pula uma etapa pela rota. Regras: "conectar bancos" só pode ser pulada (sem Open
   * Finance ainda); o perfil de investidor só é concluído pelo questionário; etapa concluída não
   * volta a ser pulada. Repetir o mesmo status não muda nada.
   */
  updateStep(
    userId: string,
    step: OnboardingStep,
    input: UpdateOnboardingStepRequest,
  ): Promise<OnboardingResponse> {
    return this.database.withUser(userId, async (tx) => {
      const current = (await this.repository.findStep(tx, userId, step))?.status ?? "pending";
      if (current !== input.status) {
        if (input.status === "completed" && CANNOT_COMPLETE[step]) {
          throw AppException.validation(CANNOT_COMPLETE[step], [
            { path: "status", code: "step_not_completable", message: CANNOT_COMPLETE[step] },
          ]);
        }
        if (current === "completed") {
          const message = "Esta etapa já foi concluída.";
          throw AppException.validation(message, [
            { path: "status", code: "step_already_completed", message },
          ]);
        }
        await this.repository.upsertStep(tx, userId, step, input.status);
      }
      return this.loadState(tx, userId);
    });
  }

  /** Para outros módulos (ex.: perfil de investidor), na transação deles. */
  async completeStep(tx: Tx, userId: string, step: OnboardingStep): Promise<void> {
    await this.repository.upsertStep(tx, userId, step, "completed");
  }

  private async loadState(tx: Tx, userId: string): Promise<OnboardingResponse> {
    const rows = new Map(
      (await this.repository.listSteps(tx, userId)).map((row) => [row.step, row]),
    );
    const steps = ONBOARDING_STEPS.map((step) => {
      const row = rows.get(step);
      return {
        step,
        status: (row?.status ?? "pending") as OnboardingStepStatus,
        updatedAt: row?.updatedAt.toISOString() ?? null,
      };
    });
    return { steps, finished: steps.every((item) => item.status !== "pending") };
  }
}
