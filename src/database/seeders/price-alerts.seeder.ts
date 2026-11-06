import { MarketService } from "@/modules/market/market.service";
import { schema } from "@/infra/database";
import type { Seeder } from "./seeder";

/**
 * Alertas de preço (PETR4 e VALE3 na compra, ITUB4 na venda), com o alvo relativo ao preço de
 * agora: a cotação, ou o valor de reserva da carteira sem ela. Nunca nascem já atingidos.
 */
export const PriceAlertsSeeder: Seeder = {
  name: "PriceAlertsSeeder",
  async run({ app, db, userId, now, portfolio, log }) {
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
    const fallback = new Map(
      portfolio.positions
        .filter((p) => p.symbol)
        .map((p) => [p.symbol!, Math.round(p.manualValueCents / Number(p.quantity))]),
    );
    await db.insert(schema.priceAlerts).values(
      portfolio.priceAlerts.map((alert) => ({
        userId,
        symbol: alert.symbol,
        direction: alert.direction,
        targetPriceCents: Math.round(
          (prices.get(alert.symbol) ?? fallback.get(alert.symbol)!) * alert.factor,
        ),
      })),
    );
    log(`${portfolio.priceAlerts.length} alertas de preço`);
  },
};
