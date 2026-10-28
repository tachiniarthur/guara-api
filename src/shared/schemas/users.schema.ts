import { z } from "zod";

/** Resposta de `GET /v1/me` e `PATCH /v1/me`. Campos ausentes vêm como `null`, nunca "". */
export const meResponseSchema = z.object({
  id: z.uuid().describe("userId do Supabase Auth"),
  displayName: z.string().nullable(),
  avatarUrl: z.url().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type MeResponse = z.output<typeof meResponseSchema>;

/** Body de `PATCH /v1/me`. `null` limpa o campo; ausente mantém. */
export const updateMeRequestSchema = z
  .strictObject({
    displayName: z.string().trim().min(1).max(80).nullable().optional(),
    avatarUrl: z
      .url({ protocol: /^https$/ })
      .max(2048)
      .nullable()
      .optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "envie ao menos um campo" });
export type UpdateMeRequest = z.output<typeof updateMeRequestSchema>;

/** Body de `POST /v1/auth/email-status`. */
export const emailStatusRequestSchema = z.strictObject({
  email: z.email().max(254),
});
export type EmailStatusRequest = z.output<typeof emailStatusRequestSchema>;

/**
 * Resposta de `POST /v1/auth/email-status`: se o e-mail já tem conta e por quais meios a pessoa
 * entra nela ("Criar conta" com um e-mail que já existe avisa em vez de mandar código).
 */
export const emailStatusResponseSchema = z.object({
  exists: z.boolean(),
  providers: z.array(z.enum(["email", "google", "apple"])),
});
export type EmailStatusResponse = z.output<typeof emailStatusResponseSchema>;
