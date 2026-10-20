import { Injectable } from "@nestjs/common";
import {
  BcbSgsClient,
  type BrapiBalanceSheet,
  BrapiClient,
  type BrapiDividends,
  type BrapiHistoryPoint,
  type BrapiHistoryRange,
  SGS_SERIES,
  type SgsPoint,
} from "@/integrations";
import { addDaysToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import type { AssetType } from "@/shared/schemas";
import { MarketCache } from "./market-cache";
import { marketDataTtlSeconds } from "./market-ttl";

const DIVIDENDS_TTL_SECONDS = 12 * 60 * 60;
const BALANCE_SHEET_TTL_SECONDS = 24 * 60 * 60;
/** O BCB publica o CDI do dia útil anterior pela manhã. */
const CDI_TTL_SECONDS = 6 * 60 * 60;
/** Janela de CDI guardada: cobre o maior período da página do ativo (1 ano) com folga. */
const CDI_WINDOW_DAYS = 400;

/**
 * Dados de mercado além da cotação (histórico, proventos, balanço, CDI), cada um com cache e
 * cópia de segurança. Falha da fonte sem cópia sobe como `UpstreamError`; quem chama decide.
 */
@Injectable()
export class MarketDataService {
  constructor(
    private readonly brapi: BrapiClient,
    private readonly sgs: BcbSgsClient,
    private readonly cache: MarketCache,
  ) {}

  get capabilities() {
    return this.brapi.capabilities;
  }

  history(
    asset: { symbol: string; assetType: AssetType },
    range: BrapiHistoryRange,
    now = new Date(),
  ): Promise<{ value: BrapiHistoryPoint[]; stale: boolean }> {
    const refresh = this.brapi.capabilities.quoteRefreshSeconds;
    if (asset.assetType === "crypto") {
      return this.cache.remember(`history:${asset.symbol}:${range}`, refresh, () =>
        this.brapi.getCryptoHistory(asset.symbol, range),
      );
    }
    return this.cache.remember(
      `history:${asset.symbol}:${range}`,
      marketDataTtlSeconds(now, refresh),
      () => this.brapi.getHistory(asset.symbol, range),
    );
  }

  dividends(symbol: string): Promise<{ value: BrapiDividends; stale: boolean }> {
    return this.cache.remember(`dividends:${symbol}`, DIVIDENDS_TTL_SECONDS, () =>
      this.brapi.getDividends(symbol),
    );
  }

  balanceSheet(symbol: string): Promise<{ value: BrapiBalanceSheet | null; stale: boolean }> {
    return this.cache.remember(`balance-sheet:${symbol}`, BALANCE_SHEET_TTL_SECONDS, () =>
      this.brapi.getLatestBalanceSheet(symbol),
    );
  }

  /** CDI diário (% ao dia) dos últimos ~400 dias, em ordem cronológica. */
  cdiDaily(now = new Date()): Promise<{ value: SgsPoint[]; stale: boolean }> {
    const today = dayKeyInSaoPaulo(now);
    return this.cache.remember("cdi:daily", CDI_TTL_SECONDS, () =>
      this.sgs.getSeries(SGS_SERIES.CDI_DAILY, addDaysToDayKey(today, -CDI_WINDOW_DAYS), today),
    );
  }

  /**
   * CDI diário desde `from` (inclusive). Dentro da janela padrão, reaproveita o cache dela;
   * antes disso, guarda a série inteira por chave de data inicial.
   */
  async cdiDailySince(from: string, now = new Date()): Promise<SgsPoint[]> {
    const today = dayKeyInSaoPaulo(now);
    if (from >= addDaysToDayKey(today, -CDI_WINDOW_DAYS)) {
      const { value } = await this.cdiDaily(now);
      return value.filter((point) => point.date >= from);
    }
    const { value } = await this.cache.remember(`cdi:daily:since:${from}`, CDI_TTL_SECONDS, () =>
      this.sgs.getSeries(SGS_SERIES.CDI_DAILY, from, today),
    );
    return value;
  }
}
