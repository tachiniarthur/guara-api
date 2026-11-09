import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import {
  ForeignListingsRegistry,
  type PriceQuote,
  REFRESH_FOREIGN_QUOTES_EVERY_MS,
  UsQuotesLicense,
  toMinorUnits,
} from "@/modules/market/prices";
import { QuotedSymbolsRegistry } from "@/modules/market/quoted-symbols.registry";
import { type QuoteSnapshot, QuotesService } from "@/modules/market/quotes.service";
import { Notifier } from "@/modules/notifications/notifier.service";
import type { AlertDirection } from "@/shared/price-alerts";
import { PriceAlertsRepository } from "./price-alerts.repository";

export interface AlertCheckResult {
  checkedSymbols: number;
  triggered: number;
}

/**
 * Disparo dos alertas, no worker (conexão de serviço, sem RLS: o SQL filtra por `user_id`).
 * Registra os tickers com alerta ativo no `refresh-quotes` (B3) e no `refresh-foreign-quotes`
 * (EUA) e, a cada atualização, dispara os alertas cuja condição o preço novo satisfaz (na moeda
 * do ativo: alvo de AAPL em dólar). Com a licença `dev`, os dos EUA só para os liberados. Cada disparo é uma transação: `active` →
 * `triggered` (`WHERE status = 'active'`) e `notify()` com `dedupeKey` `price-alert:{id}`.
 * Quem perde a corrida (outro worker, outra rodada) não notifica: nunca dispara duas vezes.
 */
@Injectable()
export class PriceAlertsChecker implements OnModuleInit {
  private readonly logger = new Logger(PriceAlertsChecker.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: PriceAlertsRepository,
    private readonly registry: QuotedSymbolsRegistry,
    private readonly quotes: QuotesService,
    private readonly notifier: Notifier,
    private readonly foreign: ForeignListingsRegistry,
    private readonly license: UsQuotesLicense,
  ) {}

  onModuleInit(): void {
    this.registry.registerSource("price-alerts", () =>
      this.serviceDb.db.transaction((tx) => this.repository.listActiveSymbols(tx)),
    );
    this.registry.onQuotesRefreshed("price-alerts", async (quotes) => {
      const result = await this.check(quotes);
      if (result.triggered > 0) this.logger.log(result, "alertas de preço disparados");
    });
    this.foreign.registerSource("price-alerts", () =>
      this.serviceDb.db.transaction((tx) =>
        this.repository.listActiveForeignListings(tx, this.license.allowlist),
      ),
    );
    this.foreign.onQuotesRefreshed("price-alerts", async (quotes) => {
      const result = await this.checkForeign(quotes);
      if (result.triggered > 0) this.logger.log(result, "alertas de preço dos EUA disparados");
    });
  }

  /**
   * Alertas de ativos de fora, com as cotações recém-buscadas (preço na moeda do ativo). Cópia
   * antiga não dispara: só o que foi buscado nos últimos 2 ciclos do job.
   */
  async checkForeign(
    quotes: Map<string, PriceQuote | null>,
    now = new Date(),
  ): Promise<AlertCheckResult> {
    const freshSince = now.getTime() - 2 * REFRESH_FOREIGN_QUOTES_EVERY_MS;
    const result: AlertCheckResult = { checkedSymbols: 0, triggered: 0 };
    for (const quote of quotes.values()) {
      const priceCents = toMinorUnits(quote?.price ?? null);
      if (!quote?.micCode || priceCents === null) continue;
      if (!quote.fetchedAt || quote.fetchedAt.getTime() < freshSince) continue;
      result.checkedSymbols += 1;
      const listing = { symbol: quote.symbol, micCode: quote.micCode };
      const candidates = await this.serviceDb.db.transaction((tx) =>
        this.repository.listTriggerable(tx, listing, priceCents, this.license.allowlist),
      );
      for (const alert of candidates) {
        try {
          if (await this.trigger(alert.userId, alert.id, priceCents, now)) result.triggered += 1;
        } catch (error) {
          this.logger.error({ alertId: alert.id, err: error }, "falha ao disparar alerta");
        }
      }
    }
    return result;
  }

  async check(
    quotes: Map<string, QuoteSnapshot | null>,
    now = new Date(),
  ): Promise<AlertCheckResult> {
    // Cópia antiga (fonte fora do ar) não dispara: só cotação buscada nos últimos 2 ciclos.
    const freshSince = now.getTime() - 2 * this.quotes.refreshSeconds * 1000;
    const result: AlertCheckResult = { checkedSymbols: 0, triggered: 0 };
    for (const [symbol, quote] of quotes) {
      if (quote?.priceCents == null || Date.parse(quote.fetchedAt) < freshSince) continue;
      const priceCents = quote.priceCents;
      result.checkedSymbols += 1;
      const candidates = await this.serviceDb.db.transaction((tx) =>
        this.repository.listTriggerable(tx, { symbol, micCode: null }, priceCents),
      );
      for (const alert of candidates) {
        try {
          if (await this.trigger(alert.userId, alert.id, priceCents, now)) result.triggered += 1;
        } catch (error) {
          this.logger.error({ alertId: alert.id, err: error }, "falha ao disparar alerta");
        }
      }
    }
    return result;
  }

  /** Dispara um alerta. `false` se outro já disparou (ou ele não está mais ativo). */
  async trigger(userId: string, alertId: string, priceCents: number, now = new Date()) {
    return this.serviceDb.db.transaction(async (tx) => {
      const alert = await this.repository.markTriggered(tx, userId, alertId, priceCents, now);
      if (!alert) return false;
      await this.notifier.notify(tx, userId, {
        type: "price_alert_triggered",
        data: {
          alertId: alert.id,
          symbol: alert.symbol,
          direction: alert.direction as AlertDirection,
          targetPriceCents: alert.targetPriceCents,
          priceCents,
          currency: alert.currency,
          micCode: alert.micCode,
        },
        dedupeKey: `price-alert:${alert.id}`,
      });
      return true;
    });
  }
}
