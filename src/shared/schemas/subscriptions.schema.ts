import { z } from "zod";
import {
  categoryIdSchema,
  percentSchema,
  signedCentsSchema,
  spendingCentsSchema,
} from "./common.schema";

const SUBSCRIPTION_STATUSES = ["active", "ignored", "stopped"] as const;
export const subscriptionStatusSchema = z
  .enum(SUBSCRIPTION_STATUSES)
  .describe(
    "ignored: não é assinatura (não volta a ser detectada); stopped: sem cobrança em 2 períodos",
  );
export const billingPeriodSchema = z.enum(["monthly", "yearly"]);

const name = z.string().trim().min(1).max(80);

export const subscriptionSchema = z.object({
  id: z.uuid(),
  /** Nome dado pelo usuário, se houver; senão o detectado. */
  name: z.string(),
  detectedName: z.string(),
  categoryId: z.string().nullable(),
  accountId: z.uuid().nullable(),
  period: billingPeriodSchema,
  amountCents: signedCentsSchema.describe("Última cobrança (ou o valor informado)"),
  averageAmountCents: signedCentsSchema.describe("Média das cobranças com o preço atual"),
  monthlyAmountCents: signedCentsSchema.describe("Por mês: anual dividida por 12"),
  lastChargeOn: z.iso.date().nullable(),
  nextChargeOn: z.iso.date().nullable().describe("Estimada: última cobrança + período"),
  chargeDay: z
    .number()
    .int()
    .nullable()
    .describe("Dia do mês em que cobra; mês mais curto cobra no último dia"),
  priceIncrease: z
    .object({
      previousAmountCents: signedCentsSchema,
      changedOn: z.iso.date(),
      pct: percentSchema,
    })
    .nullable()
    .describe("Aumento acima de 10%"),
  status: subscriptionStatusSchema,
  source: z.enum(["detected", "manual"]),
  confirmed: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Subscription = z.output<typeof subscriptionSchema>;

export const subscriptionListQuerySchema = z.object({
  status: subscriptionStatusSchema
    .optional()
    .describe("Padrão: ativas e paradas (sem as ignoradas)"),
});
export type SubscriptionListQuery = z.output<typeof subscriptionListQuerySchema>;

export const subscriptionListResponseSchema = z.object({
  data: z.array(subscriptionSchema),
  monthlyTotalCents: signedCentsSchema.describe(
    "Soma por mês das ativas (anuais divididas por 12)",
  ),
});
export type SubscriptionListResponse = z.output<typeof subscriptionListResponseSchema>;

/** Body de `POST /v1/subscriptions`: assinatura cadastrada à mão. */
export const createSubscriptionRequestSchema = z.strictObject({
  name,
  amountCents: spendingCentsSchema,
  period: billingPeriodSchema,
  nextChargeOn: z.iso.date().nullable().optional(),
  categoryId: categoryIdSchema.nullable().optional(),
});
export type CreateSubscriptionRequest = z.output<typeof createSubscriptionRequestSchema>;

/**
 * Body de `PATCH /v1/subscriptions/:id`. Nome, status (`active` ou `ignored`) e confirmação em
 * qualquer uma; valor, período, próxima cobrança e categoria só nas manuais (as detectadas vêm
 * dos lançamentos).
 */
export const updateSubscriptionRequestSchema = z
  .strictObject({
    name: name.optional(),
    status: z.enum(["active", "ignored"]).optional(),
    confirmed: z.boolean().optional(),
    amountCents: spendingCentsSchema.optional(),
    period: billingPeriodSchema.optional(),
    nextChargeOn: z.iso.date().nullable().optional(),
    categoryId: categoryIdSchema.nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "nada para alterar" });
export type UpdateSubscriptionRequest = z.output<typeof updateSubscriptionRequestSchema>;

export const subscriptionIdParamSchema = z.object({ id: z.uuid() });
