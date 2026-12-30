import { z } from "zod";
import { textPartSchema } from "./formatted.schema";

/** `GET /v1/screens/shell`: quem está logado, no menu e nos cabeçalhos do site. */
export const shellResponseSchema = z.object({
  firstName: z.string().nullable(),
  fullName: z.string().nullable(),
  initials: z.string().nullable().describe('"MD"; null sem nome no perfil'),
  banksLabel: z.string().describe('"2 de 4 bancos conectados"'),
  unreadNotifications: z.number().int(),
});
export type ShellResponse = z.output<typeof shellResponseSchema>;

/** Situação de uma conexão para a pessoa. */
export const connectionHealthSchema = z.enum(["working", "updating", "attention", "failed"]);
export type ConnectionHealth = z.output<typeof connectionHealthSchema>;

const connectionItemSchema = z.object({
  id: z.uuid(),
  institutionName: z.string(),
  health: connectionHealthSchema,
  healthLabel: z.string().describe('"Funcionando"'),
  message: z.array(textPartSchema),
  scope: z.array(z.string()).describe('O que o Guará vê: "Conta", "Cartão de crédito"'),
  lastSyncedLabel: z.string().describe('"Hoje, 14:30"; "—" se nunca atualizou'),
  consentExpiresLabel: z.string().describe('"23/09/2027"; "—" sem data'),
});
export type ConnectionItem = z.output<typeof connectionItemSchema>;

/** `GET /v1/screens/profile`: os dados da conta, o perfil de investidor e os bancos. */
export const profileScreenResponseSchema = z.object({
  account: z.object({
    displayName: z.string().nullable(),
    phone: z.string().nullable().describe("Celular em E.164"),
    cpfMasked: z.string().nullable().describe("CPF só com o miolo (***.456.789-**)"),
  }),
  investorProfile: z
    .object({ label: z.string(), detail: z.string() })
    .nullable()
    .describe("null se ainda não respondeu o questionário"),
  banks: z.object({
    planName: z.string().nullable().describe("null sem plano em vigor"),
    used: z.number().int(),
    limit: z.number().int().nullable(),
    usageLabel: z.string().describe('"2 de 4"'),
    remainingLabel: z.string().nullable().describe('"Você ainda tem 2 conexões no seu plano"'),
    connections: z.array(connectionItemSchema),
  }),
});
export type ProfileScreenResponse = z.output<typeof profileScreenResponseSchema>;
