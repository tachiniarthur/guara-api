import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { BrapiClient, isUpstreamError } from "@/integrations";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { FxSource } from "./access";
import {
  type FxPair,
  type FxRate,
  closeAnswers,
  closeWindowStart,
  isSpotFresh,
  toFxRate,
} from "./fx-rates";
import { PricesRepository } from "./prices.repository";

export type { FxPair, FxRate } from "./fx-rates";

/**
 * Câmbio pela Brapi (`/v2/currency` e a série PTAX de `/v2/currency/historical`), guardado em
 * `fx_rates`. Só existe nos planos Startup e Pro: no gratuito, ou com a fonte fora do ar, devolve
 * o último câmbio salvo (com a data dele) ou `null`, e quem converte mostra "—". Nunca inventa.
 */
@Injectable()
export class FxRatesService extends FxSource {
  private readonly logger = new Logger(FxRatesService.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: PricesRepository,
    private readonly brapi: BrapiClient,
  ) {
    super();
  }

  /** O plano da Brapi tem câmbio? */
  get available(): boolean {
    return this.brapi.capabilities.currency;
  }

  /** Câmbio para o valor atual: a cotação do momento, ou o último fechamento conhecido. */
  async current(pair: FxPair, now = new Date()): Promise<FxRate | null> {
    const db = this.serviceDb.db;
    const saved = await this.repository.latestFxRate(db, pair, "spot");
    if (saved && isSpotFresh(saved, now)) return toFxRate(saved);
    const fallback = async () =>
      saved ? toFxRate(saved) : await this.latestClose(pair, dayKeyInSaoPaulo(now));
    if (!this.available) return fallback();
    try {
      const [quote] = await this.brapi.getCurrencyQuotes([pair]);
      if (!quote) return fallback();
      const row = {
        pair,
        rateDate: dayKeyInSaoPaulo(quote.quotedAt ?? now),
        kind: "spot" as const,
        rate: quote.bid,
        quotedAt: quote.quotedAt,
        source: "brapi",
        fetchedAt: now,
      };
      await this.repository.upsertFxRates(db, [row]);
      return { pair, rate: row.rate, date: row.rateDate, kind: "spot", quotedAt: row.quotedAt };
    } catch (error) {
      if (!isUpstreamError(error)) throw error;
      this.logger.warn({ pair, kind: error.kind }, "câmbio indisponível; usando o último salvo");
      return fallback();
    }
  }

  /**
   * Câmbio de um dia (compra, aporte): o fechamento PTAX do dia ou, em fim de semana e feriado,
   * o do último dia útil antes dele. Hoje e depois de hoje (o PTAX do dia ainda não fechou), a
   * cotação do momento.
   */
  async on(pair: FxPair, day: string, now = new Date()): Promise<FxRate | null> {
    if (day >= dayKeyInSaoPaulo(now)) return this.current(pair, now);
    const db = this.serviceDb.db;
    const notBefore = closeWindowStart(day);
    const saved = await this.repository.latestFxRate(db, pair, "close", {
      onOrBefore: day,
      notBefore,
    });
    if (saved && closeAnswers(saved, day)) return toFxRate(saved);
    if (!this.available) return saved ? toFxRate(saved) : null;
    try {
      const points = await this.brapi.getCurrencyHistory(pair, notBefore, day);
      await this.repository.upsertFxRates(
        db,
        points.map((point) => ({
          pair,
          rateDate: point.date,
          kind: "close" as const,
          rate: point.value,
          quotedAt: null,
          source: "brapi",
          fetchedAt: now,
        })),
      );
    } catch (error) {
      if (!isUpstreamError(error)) throw error;
      this.logger.warn({ pair, day, kind: error.kind }, "PTAX do dia indisponível");
      return saved ? toFxRate(saved) : null;
    }
    const fresh = await this.repository.latestFxRate(db, pair, "close", {
      onOrBefore: day,
      notBefore,
    });
    return fresh ? toFxRate(fresh) : null;
  }

  private async latestClose(pair: FxPair, onOrBefore: string): Promise<FxRate | null> {
    const row = await this.repository.latestFxRate(this.serviceDb.db, pair, "close", {
      onOrBefore,
    });
    return row ? toFxRate(row) : null;
  }
}
