import { z } from "zod";

/**
 * Etapas do onboarding, na ordem em que aparecem. `bank_connection` só pode ser pulada por
 * enquanto (o Open Finance ainda não existe); `investor_profile` é concluída pelo envio do
 * questionário, não por esta rota.
 */
export const ONBOARDING_STEPS = [
  "bank_connection",
  "investor_profile",
  "assistants_and_channels",
] as const;
export const onboardingStepSchema = z.enum(ONBOARDING_STEPS);
export type OnboardingStep = z.output<typeof onboardingStepSchema>;

export const onboardingStepStatusSchema = z.enum(["pending", "completed", "skipped"]);
export type OnboardingStepStatus = z.output<typeof onboardingStepStatusSchema>;

export const onboardingResponseSchema = z.object({
  steps: z.array(
    z.object({
      step: onboardingStepSchema,
      status: onboardingStepStatusSchema,
      /** Quando a etapa foi concluída ou pulada; `null` se ainda pendente. */
      updatedAt: z.iso.datetime().nullable(),
    }),
  ),
  /** `true` quando nenhuma etapa está pendente. */
  finished: z.boolean(),
});
export type OnboardingResponse = z.output<typeof onboardingResponseSchema>;

export const onboardingStepParamSchema = z.object({ step: onboardingStepSchema });

/** Body de `PATCH /v1/onboarding/steps/:step`. */
export const updateOnboardingStepRequestSchema = z.strictObject({
  status: z.enum(["completed", "skipped"]),
});
export type UpdateOnboardingStepRequest = z.output<typeof updateOnboardingStepRequestSchema>;
