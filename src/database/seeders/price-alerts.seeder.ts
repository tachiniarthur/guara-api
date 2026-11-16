import { MarketService } from "@/modules/market/market.service";
import { schema } from "@/infra/database";
import type { Seeder } from "./seeder";

/**
 * Alertas de preço (ativos da carteira e alguns de olho), com o alvo relativo ao preço de agora:
 * a cotação, ou o valor de reserva da carteira sem ela. Um já disparou; os outros não nascem
 * atingidos.
 */
export const PriceAlertsSeeder: Seeder = {
  name: "PriceAlertsSeeder",
  async run({ app, db, userId, now, data: { portfolio }, log }) {
    if (portfolio.priceAlerts.length === 0) return log("sem alertas de preço");
    const symbols = portfolio.priceAlerts.map((alert) => alert.symbol);
    const prices = new Map<string, number>();
    try {
      const { data } = await app
        .get(MarketService, { strict: false })
        .getQuotes(userId, symbols, now);
      for (const quote of data)
        if (quote.priceCents !== null) prices.set(quote.symbol, quote.priceCents);
    } catch {
      log("sem cotação agora: alvos pelo valor de reserva");
    }
    await db.insert(schema.priceAlerts).values(
      portfolio.priceAlerts.map((alert) => {
        const price = prices.get(alert.symbol) ?? alert.fallbackPriceCents;
        const target = Math.round(price * alert.factor);
        // Disparado: o alvo foi atingido há alguns dias, a um preço um pouco além dele.
        return alert.triggered
          ? {
              userId,
              symbol: alert.symbol,
              direction: alert.direction,
              targetPriceCents: target,
              status: "triggered",
              triggeredAt: new Date(now.getTime() - 3 * 86_400_000),
              triggeredPriceCents: Math.round(target * (alert.direction === "buy" ? 0.99 : 1.01)),
            }
          : { userId, symbol: alert.symbol, direction: alert.direction, targetPriceCents: target };
      }),
    );
    log(`${portfolio.priceAlerts.length} alertas de preço`);
  },
};
