import { z } from "zod";
import { alertDirectionSchema, alertStatusSchema } from "../price-alerts.schema";
import { budgetProgressSchema } from "./budgets.schema";
import { moneyValueSchema } from "./formatted.schema";

/** Alerta de preço numa lista: a condição em palavras e quanto falta para o alvo. */
export const priceAlertRowSchema = z.object({
  id: z.uuid(),
  symbol: z.string(),
  direction: alertDirectionSchema,
  status: alertStatusSchema,
  condition: z.string().describe('"Quando cair a R$ 34,00 · agora R$ 37,82"'),
  progressPct: z.number().int().describe("0 a 100: 100 no alvo"),
  distanceLabel: z.string().describe('"Faltam 10,1%", "Sem cotação agora" ou "Disparou"'),
});
export type PriceAlertRowItem = z.output<typeof priceAlertRowSchema>;

/** `GET /v1/screens/alerts`: tetos do mês, alertas de preço ativos e os avisos já dados. */
export const alertsScreenResponseSchema = z.object({
  shortCaption: z.string().describe('"2 tetos e 1 alerta de preço"'),
  caption: z.string().describe('"2 tetos de gasto e 1 alerta de preço ativo"'),
  budgets: z.array(budgetProgressSchema),
  priceAlerts: z.array(priceAlertRowSchema),
  history: z.array(
    z.object({ id: z.uuid(), text: z.string(), whenLabel: z.string().describe('"Hoje, 14:30"') }),
  ),
});
export type AlertsScreenResponse = z.output<typeof alertsScreenResponseSchema>;

/** `GET /v1/screens/price-alerts`: todos os alertas de preço ativos. */
export const priceAlertsScreenResponseSchema = z.object({
  countLabel: z.string().describe('"3 alertas ativos"'),
  items: z.array(priceAlertRowSchema),
});
export type PriceAlertsScreenResponse = z.output<typeof priceAlertsScreenResponseSchema>;

/** `GET /v1/screens/price-alerts/:id`: um alerta, com a cotação dos últimos 30 dias. */
export const priceAlertScreenResponseSchema = priceAlertRowSchema.extend({
  micCode: z.string().nullable().describe("Bolsa dos EUA; null = B3"),
  currency: z.string().describe("Moeda do alvo e dos preços (BRL ou USD)"),
  target: moneyValueSchema,
  targetHint: z.string().describe('"avisar quando cair até"'),
  current: moneyValueSchema.describe("Preço agora"),
  currentHint: z.string().describe('"às 14:30" ou "Ontem, 17:05"; vazio sem horário'),
  distance: moneyValueSchema.describe("Quanto falta para o alvo, sem sinal"),
  details: z.array(z.object({ label: z.string(), value: z.string() })),
  tip: z.string(),
  history: z.object({
    description: z.string().describe("O gráfico em palavras, para leitores de tela"),
    prices: z
      .array(z.object({ label: z.string().describe('"17/11"'), closeCents: z.number().int() }))
      .describe("Fechamentos dos últimos 30 dias; sem histórico, só o preço de agora"),
    lowest: moneyValueSchema,
    highest: moneyValueSchema,
  }),
  trigger: z
    .object({
      price: moneyValueSchema,
      whenLabel: z.string().describe('"Hoje, 15:12"'),
    })
    .nullable()
    .describe("O disparo, quando já aconteceu"),
});
export type PriceAlertScreenResponse = z.output<typeof priceAlertScreenResponseSchema>;
