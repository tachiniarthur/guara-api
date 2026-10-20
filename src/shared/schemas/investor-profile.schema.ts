import { z } from "zod";
import { INVESTOR_PROFILES, INVESTOR_QUESTIONNAIRE } from "../investor-profile/questionnaire";
import { ASSET_CLASSES } from "../portfolio/asset-classes";

export const investorProfileKindSchema = z.enum(INVESTOR_PROFILES);
export const assetClassSchema = z.enum(ASSET_CLASSES);
/** Porcentagem como string decimal com duas casas ("40.00"). */
export const percentSchema = z.string().regex(/^-?\d+\.\d{2}$/);

export const allocationItemSchema = z.object({
  assetClass: assetClassSchema,
  label: z.string(),
  targetPct: percentSchema,
});

/** `GET /v1/investor-profile/questionnaire`. Sem os pontos das opções. */
export const questionnaireResponseSchema = z.object({
  version: z.string(),
  provisional: z.boolean().describe("true enquanto o questionário não for revisado pelo produto"),
  questions: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      options: z.array(z.object({ id: z.string(), label: z.string() })),
    }),
  ),
  profiles: z.array(
    z.object({
      profile: investorProfileKindSchema,
      label: z.string(),
      description: z.string(),
      targetAllocation: z.array(allocationItemSchema),
    }),
  ),
});
export type QuestionnaireResponse = z.output<typeof questionnaireResponseSchema>;

const answersShape = Object.fromEntries(
  INVESTOR_QUESTIONNAIRE.questions.map((question) => [
    question.id,
    z.enum(question.options.map((option) => option.id) as [string, ...string[]]),
  ]),
);

/**
 * Body de `POST /v1/investor-profile`. Exige a versão atual do questionário (se mudou, o front
 * precisa buscar de novo) e exatamente uma opção válida por pergunta.
 */
export const submitInvestorProfileRequestSchema = z.strictObject({
  questionnaireVersion: z.literal(INVESTOR_QUESTIONNAIRE.version),
  answers: z.strictObject(answersShape),
});
export interface SubmitInvestorProfileRequest {
  questionnaireVersion: string;
  answers: Record<string, string>;
}

export const investorProfileSchema = z.object({
  id: z.uuid(),
  profile: investorProfileKindSchema,
  label: z.string(),
  score: z.number().int(),
  questionnaireVersion: z.string(),
  targetAllocation: z.array(allocationItemSchema),
  answers: z.record(z.string(), z.string()),
  createdAt: z.iso.datetime(),
});
export type InvestorProfile = z.output<typeof investorProfileSchema>;

/** `GET /v1/investor-profile`: o perfil mais recente, ou `null` se nunca respondeu. */
export const currentInvestorProfileResponseSchema = z.object({
  profile: investorProfileSchema.nullable(),
});
export type CurrentInvestorProfileResponse = z.output<typeof currentInvestorProfileResponseSchema>;
