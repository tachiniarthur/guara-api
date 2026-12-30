import { z } from "zod";
import {
  assetClassSchema,
  investorProfileKindSchema,
  previewInvestorProfileRequestSchema,
} from "../investor-profile.schema";
import { labeledValueSchema, percentValueSchema, textPartSchema } from "./formatted.schema";

const targetSchema = z.object({
  assetClass: assetClassSchema,
  label: z.string(),
  share: percentValueSchema,
});

const profileNameSchema = z.object({ kind: investorProfileKindSchema, label: z.string() });

/** `GET /v1/screens/investor-profile`: as perguntas e o perfil que vale hoje. */
export const investorQuestionnaireScreenResponseSchema = z.object({
  version: z.string(),
  questions: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      why: z.string().describe("Por que a pergunta é feita"),
      options: z.array(z.object({ id: z.string(), label: z.string() })),
    }),
  ),
  profiles: z.array(profileNameSchema).describe("Do mais cuidadoso ao mais ousado"),
  current: profileNameSchema
    .extend({
      answeredOn: z.string().describe('"23/09/2026"'),
      targets: z.array(targetSchema),
    })
    .nullable()
    .describe("null se nunca respondeu"),
});
export type InvestorQuestionnaireScreenResponse = z.output<
  typeof investorQuestionnaireScreenResponseSchema
>;

/** Body de `POST /v1/screens/investor-profile/result`: só as respostas (nada é gravado). */
export const investorProfileResultRequestSchema = previewInvestorProfileRequestSchema;

const profileOptionSchema = profileNameSchema.extend({
  description: z.string(),
  riskShare: percentValueSchema.describe("Parte em renda variável e alternativos"),
  targets: z.array(targetSchema),
  effects: z.array(
    z.object({
      kind: z.enum(["comparison", "off_target", "no_action"]),
      title: z.string(),
      text: z.string(),
    }),
  ),
});
export type InvestorProfileOption = z.output<typeof profileOptionSchema>;

/** Resposta de `POST /v1/screens/investor-profile/result`: o resultado antes de salvar. */
export const investorProfileResultResponseSchema = z.object({
  suggested: investorProfileKindSchema.describe("O perfil que as respostas indicam"),
  answers: z.array(labeledValueSchema),
  profiles: z.array(profileOptionSchema).describe("Do mais cuidadoso ao mais ousado"),
  comparisons: z
    .array(
      z.object({
        from: investorProfileKindSchema,
        to: investorProfileKindSchema,
        isRiskier: z.boolean(),
        differences: z
          .array(z.object({ assetClass: assetClassSchema, points: z.number() }))
          .describe("Alvo de `to` menos o de `from`, em pontos percentuais"),
      }),
    )
    .describe("Todos os pares de perfis"),
  change: z.object({
    isSameProfile: z.boolean(),
    message: z.array(textPartSchema).describe("O perfil que vale hoje contra o indicado"),
  }),
});
export type InvestorProfileResultResponse = z.output<typeof investorProfileResultResponseSchema>;
