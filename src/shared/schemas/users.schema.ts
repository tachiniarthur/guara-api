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
