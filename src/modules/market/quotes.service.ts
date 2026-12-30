import { Injectable, Logger } from "@nestjs/common";
import { type BrapiQuote, BrapiClient, isUpstreamError } from "@/integrations";
import { chunk } from "@/shared/collections";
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
  /** Buscas em andamento: quem pede o mesmo ticker espera a mesma resposta. */
  private readonly inFlight = new Map<string, Promise<QuoteSnapshot | null>>();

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
    const unique = [...new Map(targets.map((target) => [target.symbol, target])).values()];
    const hits = await Promise.all(
      unique.map((target) => this.cache.read<QuoteSnapshot | null>(quoteKey(target.symbol))),
    );
    unique.forEach((target, index) => {
      const hit = hits[index];
      if (hit) result.set(target.symbol, hit.value);
      else misses.push(target);
    });
    const loaded = await this.loadOnce(misses, now);
    misses.forEach(({ symbol }, index) => result.set(symbol, loaded[index]!));
    return result;
  }

  /** Busca só os tickers que ninguém está buscando neste processo; pelos outros, espera. */
  private loadOnce(misses: QuoteTarget[], now: Date): Promise<Array<QuoteSnapshot | null>> {
    const fresh = misses.filter(({ symbol }) => !this.inFlight.has(symbol));
    if (fresh.length > 0) {
      const refreshed = this.refresh(fresh, now);
      for (const { symbol } of fresh) {
        const quote = refreshed
          .then((quotes) => quotes.get(symbol) ?? null)
          .finally(() => this.inFlight.delete(symbol));
        this.inFlight.set(symbol, quote);
      }
    }
    // Todo ticker que faltava está no mapa: já estava sendo buscado ou acabou de entrar.
    return Promise.all(misses.map(({ symbol }) => this.inFlight.get(symbol)!));
  }

  /**
   * O mesmo, para quem não pode confundir "o ativo não tem cotação" com "a fonte não respondeu":
   * no segundo caso, lança. Só o primeiro fica gravado no cache.
   */
  async getQuotesOrFail(
    targets: QuoteTarget[],
    now = new Date(),
  ): Promise<Map<string, QuoteSnapshot | null>> {
    const quotes = await this.getQuotes(targets, now);
    for (const [symbol, quote] of quotes) {
      if (quote === null && !(await this.cache.read(quoteKey(symbol)))) {
        throw new Error(`a fonte de cotações não respondeu por ${symbol}`);
      }
    }
    return quotes;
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

  /** Cada lote da fonte por sua conta: a falha de um não descarta as cotações dos outros. */
  private async load(
    symbols: string[],
    fetch: (symbols: string[]) => Promise<BrapiQuote[]>,
    ttlSeconds: number,
    now: Date,
  ): Promise<Map<string, QuoteSnapshot | null>> {
    const batches = chunk([...new Set(symbols)], this.brapi.capabilities.maxSymbolsPerRequest);
    const results = await Promise.all(
      batches.map((batch) => this.loadBatch(batch, fetch, ttlSeconds, now)),
    );
    return new Map(results.flat());
  }

  private async loadBatch(
    symbols: string[],
    fetch: (symbols: string[]) => Promise<BrapiQuote[]>,
    ttlSeconds: number,
    now: Date,
  ): Promise<Array<[string, QuoteSnapshot | null]>> {
    let quotes: BrapiQuote[];
    try {
      quotes = await fetch(symbols);
    } catch (error) {
      if (!isUpstreamError(error)) throw error;
      this.logger.warn(
        { service: error.service, kind: error.kind, status: error.status, symbols: symbols.length },
        "cotações indisponíveis; servindo a última conhecida",
      );
      return Promise.all(symbols.map((symbol) => this.lastKnown(symbol)));
    }

    const byRequested = new Map(quotes.map((quote) => [quote.requestedSymbol, quote]));
    return Promise.all(
      symbols.map(async (symbol): Promise<[string, QuoteSnapshot | null]> => {
        const quote = byRequested.get(symbol);
        const snapshot = quote ? toSnapshot(symbol, quote, now) : null;
        const ttl = snapshot ? ttlSeconds : Math.min(ttlSeconds, MISSING_TTL_SECONDS);
        await this.cache.write(quoteKey(symbol), snapshot, ttl);
        return [symbol, snapshot];
      }),
    );
  }

  private async lastKnown(symbol: string): Promise<[string, QuoteSnapshot | null]> {
    const stale = await this.cache.readStale<QuoteSnapshot | null>(quoteKey(symbol));
    return [symbol, stale?.value ?? null];
  }
}
