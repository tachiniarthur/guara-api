import { z } from "zod";
import { isValidCpf } from "../cpf";
import { isValidBrMobile } from "../phone";

/** CPF no fio: 11 dígitos, sem máscara, com os dígitos verificadores certos. */
export const cpfSchema = z
  .string()
  .regex(/^\d{11}$/, "CPF: informe os 11 dígitos")
  .refine(isValidCpf, "CPF inválido");

/** Celular no fio: E.164 brasileiro (+5511987654321). */
export const phoneSchema = z
  .string()
  .refine(isValidBrMobile, "Celular: informe +55, o DDD e os 9 dígitos");

/** Resposta de `GET /v1/me` e `PATCH /v1/me`. Campos ausentes vêm como `null`, nunca "". */
export const meResponseSchema = z.object({
  id: z.uuid().describe("userId do Supabase Auth"),
  displayName: z.string().nullable(),
  avatarUrl: z.url().nullable(),
  cpfMasked: z
    .string()
    .nullable()
    .describe("CPF só com o miolo (***.456.789-**); null = não informado"),
  phone: phoneSchema.nullable().describe("Celular em E.164 (+5511987654321); null = não informado"),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type MeResponse = z.output<typeof meResponseSchema>;

/** Body de `PATCH /v1/me`. `null` limpa o campo; ausente mantém. */
export const updateMeRequestSchema = z
  .strictObject({
    displayName: z.string().trim().min(1).max(80).nullable().optional(),
    phone: phoneSchema.nullable().optional(),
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
  cpf: cpfSchema.optional().describe("Se vier, a resposta diz também se o CPF já tem conta"),
});
export type EmailStatusRequest = z.output<typeof emailStatusRequestSchema>;

/**
 * Resposta de `POST /v1/auth/email-status`: se o e-mail já tem conta e por quais meios a pessoa
 * entra nela ("Criar conta" com um e-mail que já existe avisa em vez de mandar código).
 */
export const emailStatusResponseSchema = z.object({
  exists: z.boolean(),
  providers: z.array(z.enum(["email", "google", "apple"])),
  hasPassword: z
    .boolean()
    .describe(
      "A pessoa escolheu uma senha para a conta (marca `password_set` do app e do site; contas criadas só com o código no e-mail, ou com Google e Apple, não têm)",
    ),
  cpfRegistered: z.boolean().describe("O CPF enviado já tem conta (false se nenhum foi enviado)"),
});
export type EmailStatusResponse = z.output<typeof emailStatusResponseSchema>;

/** Body de `PUT /v1/me/cpf`. O CPF não muda depois de informado. */
export const setCpfRequestSchema = z.strictObject({ cpf: cpfSchema });
export type SetCpfRequest = z.output<typeof setCpfRequestSchema>;

/**
 * Body de `POST /v1/auth/login`: o `identifier` é o e-mail ou o CPF (com ou sem máscara). Quem
 * entra só com Google ou Apple não tem senha e usa o próprio botão.
 */
export const loginRequestSchema = z.strictObject({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.output<typeof loginRequestSchema>;

/** Sessão do Supabase Auth, para o app guardar com `setSession`. */
export const loginResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int().describe("Segundos até o accessToken vencer"),
});
export type LoginResponse = z.output<typeof loginResponseSchema>;
