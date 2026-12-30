import { z } from "zod";
import { ALLOCATION_STATUSES } from "../../portfolio/allocation";
import { assetClassSchema, investorProfileKindSchema } from "../investor-profile.schema";
import { moneyValueSchema, percentValueSchema } from "./formatted.schema";

const allocationStatusSchema = z.enum(ALLOCATION_STATUSES);

/** Uma classe da carteira comparada ao alvo de um perfil. */
const classComparisonSchema = z.object({
  assetClass: assetClassSchema,
  label: z.string(),
  current: percentValueSchema,
  target: percentValueSchema.nullable().describe("null sem perfil"),
  status: allocationStatusSchema.nullable(),
  differenceLabel: z.string().nullable().describe('"+17,2 p.p.", "−2 p.p." ou "no alvo"'),
});
export type ClassComparison = z.output<typeof classComparisonSchema>;

/** Alocação da carteira nas classes, contra o alvo do perfil. */
export const allocationViewSchema = z.object({
  profile: z
    .object({
      kind: investorProfileKindSchema,
      label: z.string(),
      answeredLabel: z.string().describe('"17/11/2026"'),
    })
    .nullable()
    .describe("null se o questionário nunca foi respondido"),
  total: moneyValueSchema,
  assetCountLabel: z.string().describe('"12 ativos"'),
  unvaluedNote: z.string().nullable(),
  classes: z.array(
    classComparisonSchema.extend({
      value: moneyValueSchema,
      targetValue: moneyValueSchema.nullable(),
      gapLabel: z
        .string()
        .nullable()
        .describe('"R$ 100,00 acima", "faltam R$ 100,00" ou "no alvo"'),
      message: z.string().nullable(),
    }),
  ),
  offTarget: z.object({
    count: z.number().int(),
    countLabel: z.string().describe('"2 de 4"'),
    hint: z.string().describe('"classes a mais de 2 p.p. do alvo"'),
    biggest: z
      .object({
        label: z.string(),
        differenceLabel: z.string().describe('"+12,1 p.p."'),
        distanceLabel: z.string().describe('"12,1 p.p. acima"'),
      })
      .nullable(),
  }),
});
export type AllocationView = z.output<typeof allocationViewSchema>;

/** `GET /v1/screens/investments/allocation/profiles`: a carteira contra o alvo de cada perfil. */
export const allocationProfilesScreenResponseSchema = z.object({
  countLabel: z.string().describe('"3 perfis"'),
  current: allocationViewSchema.shape.profile,
  profiles: z.array(
    z.object({
      kind: investorProfileKindSchema,
      label: z.string(),
      description: z.string(),
      isCurrent: z.boolean(),
      classes: z.array(classComparisonSchema),
    }),
  ),
});
export type AllocationProfilesScreenResponse = z.output<
  typeof allocationProfilesScreenResponseSchema
>;
