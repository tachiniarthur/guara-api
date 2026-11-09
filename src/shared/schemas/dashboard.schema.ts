import { z } from "zod";
import { budgetStatusSchema } from "./budgets.schema";
import { percentSchema } from "./investor-profile.schema";
import { billingPeriodSchema } from "./subscriptions.schema";

/**
 * Por que um bloco veio sem dado: `not_connected` = depende de conta do Open Finance e o usuário
 * não tem nenhuma (o front mostra o card "conecte seus bancos"); `unavailable` = a fonte falhou
 * agora. `null` = bloco com dado.
 */
export const dashboardBlockReasonSchema = z.enum(["not_connected", "unavailable"]).nullable();
export type DashboardBlockReason = z.output<typeof dashboardBlockReasonSchema>;

const block = <T extends z.ZodType>(data: T) =>
  z.object({ data: data.nullable(), reason: dashboardBlockReasonSchema });

const cents = z.number().int();

export const dashboardResponseSchema = z.object({
  generatedAt: z.iso.datetime(),
  netWorth: block(
    z.object({
      investedCents: cents.describe("Posições com valor conhecido"),
      belongingsNetCents: cents.describe("Bens − saldo devedor"),
      accountsCents: cents
        .nullable()
        .describe("Saldo das contas (corrente e poupança); null sem conta ou sem saldo informado"),
      totalCents: cents
        .nullable()
        .describe("Investimentos + bens + contas; null se uma conta conectada está sem saldo"),
      investmentsMonthChangeCents: cents
        .nullable()
        .describe("Variação dos investimentos no mês; null sem foto do fim do mês anterior"),
    }),
  ),
  accounts: block(
    z.object({
      totalCents: cents.nullable().describe("Soma das contas; null se alguma está sem saldo"),
      cardBillsCents: cents.nullable().describe("Soma das faturas abertas; null sem cartão"),
      items: z.array(
        z.object({
          id: z.uuid(),
          type: z.enum(["checking", "savings", "credit_card"]),
          name: z.string(),
          institutionName: z.string(),
          maskedNumber: z.string().nullable(),
          balanceCents: cents.nullable().describe("Conta: saldo; cartão: fatura aberta"),
          balanceUpdatedAt: z.iso.datetime().nullable(),
        }),
      ),
    }),
  ).describe("Saldo das contas e cartões; not_connected sem nenhuma conta"),
  monthSpending: block(
    z.object({
      month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
      spentCents: cents,
      budget: z
        .object({
          id: z.uuid(),
          limitCents: cents,
          remainingCents: cents.describe("Pode ser negativo depois do teto"),
          usedPct: percentSchema,
          projectedCents: cents.nullable(),
          status: budgetStatusSchema,
        })
        .nullable()
        .describe("Teto total do mês; null sem teto total"),
    }),
  ).describe("Gasto do mês contra o teto total; not_connected sem nenhuma conta"),
  upcomingSubscriptions: block(
    z.object({
      activeCount: z.number().int(),
      monthlyTotalCents: cents,
      items: z
        .array(
          z.object({
            id: z.uuid(),
            name: z.string(),
            amountCents: cents,
            period: billingPeriodSchema,
            nextChargeOn: z.iso.date(),
          }),
        )
        .describe("Ativas com próxima cobrança de hoje em diante, da mais próxima (até 3)"),
    }),
  ),
  connectBanks: block(
    z.object({
      connected: z.number().int().describe("0 = mostrar o convite para conectar"),
      needsAttention: z.number().int().describe("Vencendo, vencidas ou com erro"),
      nextConsentExpiresAt: z.iso.datetime().nullable(),
      lastSyncedAt: z.iso.datetime().nullable(),
    }),
  ).describe("Card 'conecte seus bancos'"),
  goals: block(
    z.object({
      count: z.number().int(),
      achieved: z.number().int(),
      items: z
        .array(
          z.object({
            id: z.uuid(),
            name: z.string(),
            targetCents: cents,
            targetDate: z.iso.date(),
            currentCents: cents.nullable(),
            pct: percentSchema.nullable(),
          }),
        )
        .describe("As de prazo mais próximo, ainda não atingidas (até 3)"),
    }),
  ),
  priceAlerts: block(
    z.object({
      activeCount: z.number().int(),
      nearTarget: z
        .array(
          z.object({
            id: z.uuid(),
            symbol: z.string(),
            micCode: z.string().nullable().describe("null = B3"),
            currency: z.string().describe("moeda do alvo e do preço (BRL ou USD)"),
            assetName: z.string().nullable(),
            direction: z.enum(["buy", "sell"]),
            targetPriceCents: cents,
            currentPriceCents: cents,
            distancePct: percentSchema,
          }),
        )
        .describe("Alertas ativos mais perto do alvo (até 3)"),
    }),
  ),
  notifications: block(z.object({ unreadCount: z.number().int() })),
});
export type DashboardResponse = z.output<typeof dashboardResponseSchema>;
