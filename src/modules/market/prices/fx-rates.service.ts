import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { BrapiClient, isUpstreamError } from "@/integrations";
import { addDaysToDayKey, b3Holidays, dayKeyInSaoPaulo } from "@/shared/dates";
import { type FxKind, type FxRateRow, PricesRepository } from "./prices.repository";

/** Pares usados hoje: o dólar em reais. */
export type FxPair = "USD-BRL";

/** Câmbio usado numa conversão: o valor e o dia dele (o que o app mostra ao lado do valor). */
export interface FxRate {
  pair: FxPair;
  /** Reais por 1 unidade da moeda de origem, texto decimal. */
  rate: string;
  /** Dia do câmbio, "YYYY-MM-DD" em São Paulo. */
  date: string;
  /** `close`: fechamento PTAX do dia; `spot`: cotação do momento. */
  kind: FxKind;
  quotedAt: Date | null;
}

/** A cotação do momento vale por meia hora; depois, busca de novo. */
const SPOT_TTL_MS = 30 * 60 * 1000;
/** Janela para achar o último fechamento antes de um dia sem PTAX (fim de semana, feriado). */
const CLOSE_LOOKBACK_DAYS = 10;

/**
 * Dia com PTAX: dia útil bancário (segunda a sexta, fora dos feriados nacionais). Usa o
 * calendário da B3, menos 24 e 31 de dezembro, que não têm pregão mas têm PTAX.
 */
function hasPtax(day: string): boolean {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  if (day.endsWith("-12-24") || day.endsWith("-12-31")) return true;
  return !b3Holidays(year).has(day);
}

/** Entre o fechamento salvo e o dia pedido não há nenhum dia com PTAX? */
function noPtaxBetween(saved: string, day: string): boolean {
  for (
    let current = addDaysToDayKey(saved, 1);
    current <= day;
    current = addDaysToDayKey(current, 1)
  ) {
    if (hasPtax(current)) return false;
  }
  return true;
}

const toFxRate = (row: FxRateRow): FxRate => ({
  pair: row.pair as FxPair,
  rate: row.rate,
  date: row.rateDate,
  kind: row.kind as FxKind,
  quotedAt: row.quotedAt,
});

/**
 * Câmbio pela Brapi (`/v2/currency` e a série PTAX de `/v2/currency/historical`), guardado em
 * `fx_rates`. Só existe nos planos Startup e Pro: no gratuito, ou com a fonte fora do ar, devolve
 * o último câmbio salvo (com a data dele) ou `null`, e quem converte mostra "—". Nunca inventa.
 */
@Injectable()
export class FxRatesService {
  private readonly logger = new Logger(FxRatesService.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: PricesRepository,
    private readonly brapi: BrapiClient,
  ) {}

  /** O plano da Brapi tem câmbio? */
  get available(): boolean {
    return this.brapi.capabilities.currency;
  }

  /** Câmbio para o valor atual: a cotação do momento, ou o último fechamento conhecido. */
  async current(pair: FxPair, now = new Date()): Promise<FxRate | null> {
    const db = this.serviceDb.db;
    const saved = await this.repository.latestFxRate(db, pair, "spot");
    if (saved && now.getTime() - saved.fetchedAt.getTime() < SPOT_TTL_MS) return toFxRate(saved);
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
    const notBefore = addDaysToDayKey(day, -CLOSE_LOOKBACK_DAYS);
    const saved = await this.repository.latestFxRate(db, pair, "close", {
      onOrBefore: day,
      notBefore,
    });
    // O dia exato, ou o último antes dele quando os dias do meio não têm PTAX (fim de semana,
    // feriado) e a série já foi buscada depois do dia.
    if (
      saved &&
      (saved.rateDate === day ||
        (noPtaxBetween(saved.rateDate, day) && dayKeyInSaoPaulo(saved.fetchedAt) > day))
    ) {
      return toFxRate(saved);
    }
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
