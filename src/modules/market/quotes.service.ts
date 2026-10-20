import { Injectable, Logger } from "@nestjs/common";
import { type BrapiQuote, BrapiClient, isUpstreamError } from "@/integrations";
import type { AssetType } from "@/shared/schemas";
import { MarketCache } from "./market-cache";
import { marketDataTtlSeconds } from "./market-ttl";

export interface QuoteTarget {
  symbol: string;
  assetType: AssetType;
}

/** Cotação guardada no cache (datas em ISO, para ir e voltar do JSON). */
export interface QuoteSnapshot {
  symbol: string;
  priceCents: number | null;
  previousCloseCents: number | null;
  changePercent: string | null;
  dayHighCents: number | null;
  dayLowCents: number | null;
  week52HighCents: number | null;
  week52LowCents: number | null;
  quotedAt: string | null;
  fetchedAt: string;
}

/** Ticker que a fonte não conhece não muda de ideia em minutos, mas pode passar a existir. */
const MISSING_TTL_SECONDS = 60 * 60;

const quoteKey = (symbol: string) => `quote:${symbol}`;

function toSnapshot(symbol: string, quote: BrapiQuote, fetchedAt: Date): QuoteSnapshot {
  return {
    symbol,
    priceCents: quote.priceCents,
    previousCloseCents: quote.previousCloseCents,
    changePercent: quote.changePercent,
    dayHighCents: quote.dayHighCents,
    dayLowCents: quote.dayLowCents,
    week52HighCents: quote.week52HighCents,
    week52LowCents: quote.week52LowCents,
    quotedAt: quote.quotedAt?.toISOString() ?? null,
    fetchedAt: fetchedAt.toISOString(),
  };
}

/**
 * Cotações com cache em Redis (`market:quote:{ticker}`), usado pelos dois processos. O TTL
 * segue o pregão (`marketDataTtlSeconds`); cripto negocia sempre e usa o intervalo do plano.
 * Se a Brapi falhar, serve a última cotação conhecida, ou `null`; nunca derruba quem chamou.
 */
@Injectable()
export class QuotesService {
  private readonly logger = new Logger(QuotesService.name);

  constructor(
    private readonly brapi: BrapiClient,
    private readonly cache: MarketCache,
  ) {}

  get refreshSeconds(): number {
    return this.brapi.capabilities.quoteRefreshSeconds;
  }

  /** Cotação por ticker (chave = ticker pedido). `null` quando não há cotação. */
  async getQuotes(
    targets: QuoteTarget[],
    now = new Date(),
  ): Promise<Map<string, QuoteSnapshot | null>> {
    const result = new Map<string, QuoteSnapshot | null>();
    const misses: QuoteTarget[] = [];
    for (const target of targets) {
      if (result.has(target.symbol)) continue;
      const hit = await this.cache.read<QuoteSnapshot | null>(quoteKey(target.symbol));
      if (hit) result.set(target.symbol, hit.value);
      else misses.push(target);
    }
    for (const [symbol, quote] of await this.refresh(misses, now)) result.set(symbol, quote);
    return result;
  }

  /** Busca na fonte sem olhar o cache e grava o resultado (job de atualização). */
  async refresh(
    targets: QuoteTarget[],
    now = new Date(),
  ): Promise<Map<string, QuoteSnapshot | null>> {
    const stocks = targets.filter((target) => target.assetType !== "crypto").map((t) => t.symbol);
    const coins = targets.filter((target) => target.assetType === "crypto").map((t) => t.symbol);
    const [fromStocks, fromCoins] = await Promise.all([
      this.load(
        stocks,
        (symbols) => this.brapi.getQuotes(symbols),
        marketDataTtlSeconds(now, this.refreshSeconds),
        now,
      ),
      this.load(coins, (symbols) => this.brapi.getCryptoQuotes(symbols), this.refreshSeconds, now),
    ]);
    return new Map([...fromStocks, ...fromCoins]);
  }

  private async load(
    symbols: string[],
    fetch: (symbols: string[]) => Promise<BrapiQuote[]>,
    ttlSeconds: number,
    now: Date,
  ): Promise<Map<string, QuoteSnapshot | null>> {
    const result = new Map<string, QuoteSnapshot | null>();
    if (symbols.length === 0) return result;

    let quotes: BrapiQuote[];
    try {
      quotes = await fetch(symbols);
    } catch (error) {
      if (!isUpstreamError(error)) throw error;
      this.logger.warn(
        { service: error.service, kind: error.kind, status: error.status, symbols: symbols.length },
        "cotações indisponíveis; servindo a última conhecida",
      );
      for (const symbol of symbols) {
        const stale = await this.cache.readStale<QuoteSnapshot | null>(quoteKey(symbol));
        result.set(symbol, stale?.value ?? null);
      }
      return result;
    }

    const byRequested = new Map(quotes.map((quote) => [quote.requestedSymbol, quote]));
    for (const symbol of symbols) {
      const quote = byRequested.get(symbol);
      const snapshot = quote ? toSnapshot(symbol, quote, now) : null;
      await this.cache.write(
        quoteKey(symbol),
        snapshot,
        snapshot ? ttlSeconds : Math.min(ttlSeconds, MISSING_TTL_SECONDS),
      );
      result.set(symbol, snapshot);
    }
    return result;
  }
}
