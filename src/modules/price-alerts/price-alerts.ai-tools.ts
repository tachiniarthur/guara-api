import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { ToolRegistry, defineTool } from "@/modules/ai";
import { money, pct } from "@/shared/ai";
import { alertStatusSchema } from "@/shared/schemas";
import { PriceAlertsService } from "./price-alerts.service";

/** Alertas mandados ao modelo; o total vai junto. */
const MAX_ALERTS = 50;

/** Tools de alertas de preço para o Lobo Guará (só leitura). */
@Injectable()
export class PriceAlertsAiTools implements OnModuleInit {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly alerts: PriceAlertsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(
      defineTool({
        name: "list_price_alerts",
        label: "seus alertas de preço",
        description:
          "Alertas de preço do usuário (B3 em reais; EUA em dólares): ticker, bolsa, preço alvo, quando avisa (when: falls_to_target " +
          "= quando cair até o alvo; rises_to_target = quando subir até ele), status (active ou " +
          "triggered), preço atual e distância até o alvo. Traz os 50 mais recentes e o total. " +
          "Filtro opcional por status.",
        inputSchema: z.object({ status: alertStatusSchema.optional() }),
        execute: async ({ userId }, { status }) => {
          const { data } = await this.alerts.list(userId, { status });
          return {
            total: data.length,
            alerts: data.slice(0, MAX_ALERTS).map((alert) => ({
              symbol: alert.symbol,
              exchange: alert.micCode ?? "B3",
              assetName: alert.assetName,
              // Neutro de propósito: "buy"/"sell" levaria o modelo a falar em comprar e vender.
              when: alert.direction === "buy" ? "falls_to_target" : "rises_to_target",
              target: money(alert.targetPriceCents, alert.currency),
              status: alert.status,
              currentPrice: money(alert.currentPriceCents, alert.currency),
              distancePct: pct(alert.distancePct),
              triggeredAt: alert.triggeredAt,
              triggeredPrice: money(alert.triggeredPriceCents, alert.currency),
            })),
          };
        },
      }),
    );
  }
}
