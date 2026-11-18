import { z } from "zod";
import {
  INVESTOR_PROFILES,
  INVESTOR_QUESTIONNAIRE,
  type InvestorProfileKind,
} from "../investor-profile/questionnaire";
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
      summary: z.string().describe("rótulo curto no resumo das respostas"),
      why: z.string().describe("por que a pergunta é feita"),
      options: z.array(
        z.object({
          id: z.string(),
          label: z.string(),
          short: z.string().describe("a opção em poucas palavras, para o resumo"),
        }),
      ),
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
 * precisa buscar de novo) e exatamente uma opção válida por pergunta. `chosenProfile`: a pessoa
 * escolheu outro perfil que não o indicado; só vale com o termo aceito (`acceptedChangeTerm`).
 */
export const submitInvestorProfileRequestSchema = z
  .strictObject({
    questionnaireVersion: z.literal(INVESTOR_QUESTIONNAIRE.version),
    answers: z.strictObject(answersShape),
    chosenProfile: investorProfileKindSchema
      .optional()
      .describe("outro perfil escolhido pela pessoa no lugar do indicado"),
    acceptedChangeTerm: z
      .literal(true)
      .optional()
      .describe("aceite do termo de troca de perfil; obrigatório com chosenProfile"),
  })
  .refine((body) => body.chosenProfile === undefined || body.acceptedChangeTerm === true, {
    path: ["acceptedChangeTerm"],
    message: "aceite o termo para escolher outro perfil",
  });
export interface SubmitInvestorProfileRequest {
  questionnaireVersion: string;
  answers: Record<string, string>;
  chosenProfile?: InvestorProfileKind;
  acceptedChangeTerm?: true;
}

/** Body de `POST /v1/investor-profile/preview`: só as respostas (nada é gravado). */
export const previewInvestorProfileRequestSchema = z.strictObject({
  questionnaireVersion: z.literal(INVESTOR_QUESTIONNAIRE.version),
  answers: z.strictObject(answersShape),
});

/** O perfil que as respostas indicam, sem gravar (resultado antes de salvar). */
export const investorProfilePreviewSchema = z.object({
  profile: investorProfileKindSchema,
  label: z.string(),
  score: z.number().int(),
  targetAllocation: z.array(allocationItemSchema),
});
export type InvestorProfilePreview = z.output<typeof investorProfilePreviewSchema>;

export const investorProfileSchema = z.object({
  id: z.uuid(),
  profile: investorProfileKindSchema.describe("o perfil que vale (o indicado ou o escolhido)"),
  label: z.string(),
  suggestedProfile: investorProfileKindSchema.describe("o perfil indicado pelo questionário"),
  chosenByUser: z.boolean().describe("true = a pessoa trocou o indicado, com o termo aceito"),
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
