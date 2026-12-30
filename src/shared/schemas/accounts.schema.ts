import { z } from "zod";
import { percentSchema, signedCentsSchema } from "./common.schema";
import { spendingTransactionSchema } from "./insights.schema";

export const accountSchema = z.object({
  id: z.uuid(),
  type: z.enum(["checking", "savings", "credit_card"]),
  name: z.string(),
  institutionName: z.string(),
  maskedNumber: z.string().nullable().describe('"•••• 1234"; nunca o número inteiro'),
  balanceCents: signedCentsSchema
    .nullable()
    .describe("Conta: saldo disponível (negativo no cheque especial). Cartão: fatura aberta"),
  creditLimitCents: signedCentsSchema.nullable().describe("Só cartão"),
  availableCreditCents: signedCentsSchema.nullable().describe("Cartão: limite − fatura aberta"),
  creditUsedPct: percentSchema.nullable().describe("Cartão: parte do limite usada"),
  balanceUpdatedAt: z.iso.datetime().nullable(),
  connectionStatus: z
    .enum(["active", "expiring", "expired", "error"])
    .describe("expiring/expired: o consentimento precisa ser renovado; error: falha no banco"),
  lastSyncedAt: z.iso.datetime().nullable(),
});
export type Account = z.output<typeof accountSchema>;

/** `GET /v1/accounts`. Sem banco conectado: lista vazia e totais `null` (não zero). */
export const accountListResponseSchema = z.object({
  hasAccounts: z.boolean(),
  totalCents: signedCentsSchema
    .nullable()
    .describe("Soma das contas; null se alguma está sem saldo"),
  cardBillsCents: signedCentsSchema
    .nullable()
    .describe("Soma das faturas abertas; null sem cartão"),
  data: z.array(accountSchema),
});
export type AccountListResponse = z.output<typeof accountListResponseSchema>;

/** `GET /v1/accounts/:id`: a conta, o movimento do mês e os últimos lançamentos. */
export const accountDetailResponseSchema = accountSchema.extend({
  month: z.string().describe("Mês atual (São Paulo), YYYY-MM"),
  monthSpentCents: signedCentsSchema.describe(
    "Gasto no mês nesta conta (compras, tarifas, menos estornos)",
  ),
  monthIncomeCents: signedCentsSchema.describe("Receita no mês nesta conta"),
  recentTransactions: z.array(spendingTransactionSchema).describe("Os 5 mais recentes"),
});
export type AccountDetailResponse = z.output<typeof accountDetailResponseSchema>;

export const accountIdParamSchema = z.object({ id: z.uuid() });
