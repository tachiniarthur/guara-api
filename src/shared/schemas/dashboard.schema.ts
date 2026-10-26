import { z } from "zod";
import { percentSchema } from "./investor-profile.schema";

/**
 * Por que um bloco veio sem dado: `coming_soon` = depende de uma etapa que ainda não chegou
 * (contas e gastos, Open Finance); `unavailable` = a fonte falhou agora. `null` = bloco com dado.
 */
export const dashboardBlockReasonSchema = z.enum(["coming_soon", "unavailable"]).nullable();
export type DashboardBlockReason = z.output<typeof dashboardBlockReasonSchema>;

const block = <T extends z.ZodType>(data: T) =>
  z.object({ data: data.nullable(), reason: dashboardBlockReasonSchema });

/** Bloco que ainda não tem fonte: sempre `{ data: null, reason: "coming_soon" }`. */
const pending = z.object({ data: z.null(), reason: dashboardBlockReasonSchema });

const cents = z.number().int();

export const dashboardResponseSchema = z.object({
  generatedAt: z.iso.datetime(),
  netWorth: block(
    z.object({
      investedCents: cents.describe("Posições com valor conhecido"),
      belongingsNetCents: cents.describe("Bens − saldo devedor"),
      accountsCents: cents.nullable().describe("Saldo das contas; null até o Open Finance"),
      totalCents: cents,
      investmentsMonthChangeCents: cents
        .nullable()
        .describe("Variação dos investimentos no mês; null sem foto do fim do mês anterior"),
    }),
  ),
  accounts: pending.describe("Saldo das contas (Open Finance)"),
  monthSpending: pending.describe("Gasto do mês contra o teto total"),
  upcomingSubscriptions: pending.describe("Próximas cobranças de assinaturas"),
  connectBanks: pending.describe("Card 'conecte seus bancos'"),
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
