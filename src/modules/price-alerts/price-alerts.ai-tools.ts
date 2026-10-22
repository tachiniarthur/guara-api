import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { ToolRegistry, defineTool } from "@/modules/ai";
import { brl, pct } from "@/shared/ai";
import { alertStatusSchema } from "@/shared/schemas";
import { PriceAlertsService } from "./price-alerts.service";

/** Tools de alertas de preço para os assistentes (só leitura). */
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
        description:
          "Alertas de preço do usuário: ticker, preço alvo, quando avisa (when: falls_to_target " +
          "= quando cair até o alvo; rises_to_target = quando subir até ele), status (active ou " +
          "triggered), preço atual e distância até o alvo. Filtro opcional por status.",
        inputSchema: z.object({ status: alertStatusSchema.optional() }),
        execute: async ({ userId }, { status }) => {
          const { data } = await this.alerts.list(userId, { status });
          return {
            alerts: data.map((alert) => ({
              symbol: alert.symbol,
              assetName: alert.assetName,
              // Neutro de propósito: "buy"/"sell" levaria o modelo a falar em comprar e vender.
              when: alert.direction === "buy" ? "falls_to_target" : "rises_to_target",
              target: brl(alert.targetPriceCents),
              status: alert.status,
              currentPrice: brl(alert.currentPriceCents),
              distancePct: pct(alert.distancePct),
              triggeredAt: alert.triggeredAt,
              triggeredPrice: brl(alert.triggeredPriceCents),
            })),
          };
        },
      }),
    );
  }
}
