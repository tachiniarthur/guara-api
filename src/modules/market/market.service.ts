import { Injectable, Logger } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import { BRAPI_HISTORY_RANGES, type BrapiHistoryRange, isUpstreamError } from "@/integrations";
import { addMonthsToDayKey, dayKeyInSaoPaulo, isB3SessionOpen } from "@/shared/dates";
import {
  type PricePoint,
  centsToReais,
  dec,
  periodPerformance,
  toPercentString,
} from "@/shared/finance";
import {
  type AssetDetailResponse,
  type AssetQuoteResponse,
  type AssetSearchQuery,
  type AssetSearchResponse,
  type AssetSummary,
  type AssetType,
  DATA_PLAN_LIMITS,
  type HistoryResponse,
  type MarketHistoryRange,
  PERFORMANCE_PERIODS,
  type Performance,
  type PerformancePeriod,
  type Quote,
  type QuotesResponse,
} from "@/shared/schemas";
import type { ReferenceRate, ReferenceRateSeries } from "@/shared/simulations";
import { MarketDataService } from "./market-data.service";
import { type AssetRow, MarketRepository } from "./market.repository";
import { B3_MIC_CODE, PricesService, priceKey } from "./prices";
import { type QuoteSnapshot, QuotesService } from "./quotes.service";

type DataPlanLimit = (typeof DATA_PLAN_LIMITS)[number];

const PERIOD_MONTHS: Record<PerformancePeriod, number> = { "1mo": 1, "3mo": 3, "6mo": 6, "1y": 12 };
/** Tipos com balanço e proventos na rota de ações da Brapi. FII usa outra rota (plano Pro). */
const COMPANY_TYPES: ReadonlySet<AssetType> = new Set(["stock", "unit"]);
const DIVIDEND_TYPES: ReadonlySet<AssetType> = new Set(["stock", "unit", "bdr"]);
const MAX_CORPORATE_EVENTS = 20;

const rangeIndex = (range: BrapiHistoryRange) => BRAPI_HISTORY_RANGES.indexOf(range);

/** A janela pedida, ou a maior que o plano permite. */
function clampRange(requested: BrapiHistoryRange, max: BrapiHistoryRange): BrapiHistoryRange {
  return rangeIndex(requested) <= rangeIndex(max) ? requested : max;
}

function toSummary(row: AssetRow): AssetSummary {
  return {
    symbol: row.symbol,
    name: row.name,
    longName: row.longName,
    assetType: row.assetType as AssetType,
    sector: row.sector,
    logoUrl: row.logoUrl,
    currency: row.currency,
  };
}

function toQuote(symbol: string, snapshot: QuoteSnapshot | null | undefined): Quote {
  return {
    symbol,
    priceCents: snapshot?.priceCents ?? null,
    previousCloseCents: snapshot?.previousCloseCents ?? null,
    changePercent: snapshot?.changePercent ?? null,
    dayHighCents: snapshot?.dayHighCents ?? null,
    dayLowCents: snapshot?.dayLowCents ?? null,
    week52HighCents: snapshot?.week52HighCents ?? null,
    week52LowCents: snapshot?.week52LowCents ?? null,
    quotedAt: snapshot?.quotedAt ?? null,
    fetchedAt: snapshot?.fetchedAt ?? null,
  };
}

const emptyPerformance = (period: PerformancePeriod): Performance => ({
  period,
  from: null,
  to: null,
  returnPct: null,
  cdiPct: null,
  volatilityPct: null,
  sharpe: null,
});

/**
 * Mercado: busca no catálogo, cotações, histórico e página do ativo. Leitura do catálogo pelo
 * `withUser()` (tabela global com policy de leitura). Ticker fora do catálogo não chega à
 * Brapi, para não gastar a cota com qualquer texto.
 */
@Injectable()
export class MarketService {
  private readonly logger = new Logger(MarketService.name);

  constructor(
    private readonly database: Database,
    private readonly repository: MarketRepository,
    private readonly quotes: QuotesService,
    private readonly data: MarketDataService,
    private readonly prices: PricesService,
  ) {}

  /**
   * Cotação de um ativo de qualquer mercado (B3 sem `mic`; EUA com XNAS, ARCX...), com o valor
   * em reais e o câmbio usado. Sem cotação, fora da licença dos EUA ou sem câmbio, os campos
   * vêm `null`; nunca 404 (o ticker de fora não está no catálogo da B3).
   */
  async assetQuote(
    userId: string,
    symbol: string,
    micCode: string | null,
    now = new Date(),
  ): Promise<AssetQuoteResponse> {
    const mic = micCode === B3_MIC_CODE ? null : micCode;
    const quotes = await this.prices.quotesInBrl(userId, [{ symbol, micCode: mic }], now);
    const found = quotes.get(priceKey(symbol, mic)) ?? null;
    const quote = found?.quote ?? null;
    return {
      symbol,
      micCode: mic,
      currency: quote?.currency ?? null,
      price: quote?.price ?? null,
      previousClose: quote?.previousClose ?? null,
      changePercent: quote?.changePercent ?? null,
      priceBrlCents: found?.priceBrlCents ?? null,
      fx: found?.fx
        ? { pair: found.fx.pair, rate: found.fx.rate, date: found.fx.date, kind: found.fx.kind }
        : null,
      asOf: quote?.asOf?.toISOString() ?? null,
      fetchedAt: quote?.fetchedAt?.toISOString() ?? null,
      source: quote?.source ?? null,
      delayed: quote?.delayed ?? null,
    };
  }

  async search(userId: string, query: AssetSearchQuery): Promise<AssetSearchResponse> {
    const rows = await this.database.withUser(userId, (tx) => this.repository.search(tx, query));
    return { data: rows.map(toSummary) };
  }

  /** Ativos do catálogo pelos tickers. Exportado para carteira e alertas. */
  async findAssets(userId: string, symbols: string[]): Promise<Map<string, AssetSummary>> {
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.findBySymbols(tx, symbols),
    );
    return new Map(rows.map((row) => [row.symbol, toSummary(row)]));
  }

  /** Cotação de cada ticker pedido, na mesma ordem. Fora do catálogo ou sem cotação: `null`s. */
  async getQuotes(userId: string, symbols: string[], now = new Date()): Promise<QuotesResponse> {
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.findBySymbols(tx, symbols),
    );
    // Ativo que saiu da fonte (`isActive` falso) nunca tem preço: não gasta pedido.
    const snapshots = await this.quotes.getQuotes(
      rows.filter((row) => row.isActive).map(toSummary),
      now,
    );
    return {
      marketOpen: isB3SessionOpen(now),
      data: symbols.map((symbol) => toQuote(symbol, snapshots.get(symbol))),
    };
  }

  /**
   * Último valor salvo de cada taxa de referência (o worker sincroniza todo
   * dia). Taxa que nunca foi sincronizada não aparece no mapa. Exportado para o simulador.
   */
  async referenceRates(
    userId: string,
  ): Promise<Partial<Record<ReferenceRateSeries, ReferenceRate>>> {
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.listReferenceRates(tx),
    );
    return Object.fromEntries(rows.map((row) => [row.series, row]));
  }

  /** CDI diário (% ao dia) desde `from`, para comparar a carteira. Fonte fora do ar: `null`. */
  async cdiDailySince(
    from: string,
    now = new Date(),
  ): Promise<{ date: string; value: string }[] | null> {
    try {
      return await this.data.cdiDailySince(from, now);
    } catch (error) {
      if (isUpstreamError(error)) {
        this.logger.warn({ kind: error.kind, status: error.status }, "CDI indisponível");
        return null;
      }
      throw error;
    }
  }

  async getHistory(
    userId: string,
    symbol: string,
    requestedRange: MarketHistoryRange,
    now = new Date(),
  ): Promise<HistoryResponse> {
    const asset = await this.getAssetOrThrow(userId, symbol);
    const range = clampRange(requestedRange, this.data.capabilities.maxHistoryRange);
    let points;
    try {
      ({ value: points } = await this.data.history(asset, range, now));
    } catch (error) {
      if (isUpstreamError(error)) {
        this.logger.warn({ kind: error.kind, status: error.status }, "histórico indisponível");
        throw AppException.upstreamUnavailable();
      }
      throw error;
    }
    return {
      symbol,
      requestedRange,
      range,
      limitedByPlan: range !== requestedRange,
      points: points.map((point) => ({ date: point.date, closeCents: point.closeCents })),
    };
  }

  /**
   * Página do ativo. Cada bloco é independente: se a fonte de um falhar, ele vem `null` e o
   * resto sai normalmente. Recurso fora do plano da Brapi vem `null` e entra em `dataPlanLimits`.
   */
  async getAsset(userId: string, symbol: string, now = new Date()): Promise<AssetDetailResponse> {
    const asset = await this.getAssetOrThrow(userId, symbol);
    const limits: DataPlanLimit[] = [];
    const [snapshots, performance, fundamentals, dividends] = await Promise.all([
      this.quotes.getQuotes([asset], now),
      this.performance(asset, limits, now),
      this.fundamentals(asset, limits),
      this.dividends(asset, limits, now),
    ]);
    const quote = toQuote(symbol, snapshots.get(symbol));

    let dividendYieldPct: string | null = null;
    if (dividends && quote.priceCents) {
      dividendYieldPct = toPercentString(
        dec(dividends.totalPerShare).dividedBy(centsToReais(quote.priceCents)),
      );
    }

    return {
      asset,
      quote,
      performance,
      fundamentals,
      dividends: dividends && {
        last12Months: dividends.last12Months,
        totalPerShare: dividends.totalPerShare,
        dividendYieldPct,
      },
      corporateEvents: dividends?.events ?? null,
      dataPlanLimits: DATA_PLAN_LIMITS.filter((limit) => limits.includes(limit)),
    };
  }

  /** Rentabilidade, CDI e risco do ativo por período; sem fonte, os campos vêm `null`. */
  async getPerformance(userId: string, symbol: string, now = new Date()): Promise<Performance[]> {
    return this.performance(await this.getAssetOrThrow(userId, symbol), [], now);
  }

  private async getAssetOrThrow(userId: string, symbol: string): Promise<AssetSummary> {
    const asset = (await this.findAssets(userId, [symbol])).get(symbol);
    if (!asset) throw AppException.notFound("Não encontramos esse ativo.");
    return asset;
  }

  private async performance(
    asset: AssetSummary,
    limits: DataPlanLimit[],
    now: Date,
  ): Promise<Performance[]> {
    const max = this.data.capabilities.maxHistoryRange;
    if (rangeIndex(max) < rangeIndex("1y")) limits.push("long_history");
    const [history, cdi] = await Promise.all([
      this.data.history(asset, clampRange("1y", max), now).catch((error: unknown) => {
        if (isUpstreamError(error)) return null;
        throw error;
      }),
      this.data.cdiDaily(now).catch((error: unknown) => {
        if (isUpstreamError(error)) return null;
        throw error;
      }),
    ]);
    if (!history) return PERFORMANCE_PERIODS.map(emptyPerformance);

    const prices: PricePoint[] = history.value.flatMap((point) => {
      const price =
        point.adjustedClose ??
        (point.closeCents === null ? null : centsToReais(point.closeCents).toString());
      return price === null ? [] : [{ date: point.date, price }];
    });
    const today = dayKeyInSaoPaulo(now);
    return PERFORMANCE_PERIODS.map((period) => {
      const result = periodPerformance(
        prices,
        cdi?.value ?? null,
        addMonthsToDayKey(today, -PERIOD_MONTHS[period]),
        { annualize: asset.assetType !== "crypto" },
      );
      if (!result) return emptyPerformance(period);
      return {
        period,
        from: result.from,
        to: result.to,
        returnPct: toPercentString(result.return),
        cdiPct: result.cdi && toPercentString(result.cdi),
        volatilityPct: result.volatility && toPercentString(result.volatility),
        sharpe: result.sharpe && result.sharpe.toFixed(2),
      };
    });
  }

  private async fundamentals(
    asset: AssetSummary,
    limits: DataPlanLimit[],
  ): Promise<AssetDetailResponse["fundamentals"]> {
    if (!COMPANY_TYPES.has(asset.assetType)) return null;
    if (!this.data.capabilities.balanceSheet) {
      limits.push("fundamentals");
      return null;
    }
    try {
      return (await this.data.balanceSheet(asset.symbol)).value;
    } catch (error) {
      if (isUpstreamError(error)) return null;
      throw error;
    }
  }

  private async dividends(asset: AssetSummary, limits: DataPlanLimit[], now: Date) {
    if (!DIVIDEND_TYPES.has(asset.assetType)) return null;
    if (!this.data.capabilities.dividends) {
      limits.push("dividends");
      return null;
    }
    let value;
    try {
      ({ value } = await this.data.dividends(asset.symbol));
    } catch (error) {
      if (isUpstreamError(error)) return null;
      throw error;
    }
    const today = dayKeyInSaoPaulo(now);
    const since = addMonthsToDayKey(today, -12);
    // Conta pela data com (último dia para ter direito); sem ela, pela ex-data ou pagamento.
    const last12Months = value.cash
      .filter((item) => {
        const reference = item.lastDatePrior ?? item.exDate ?? item.paymentDate;
        return reference !== null && reference > since && reference <= today;
      })
      .map((item) => ({
        label: item.label,
        ratePerShare: item.ratePerShare,
        lastDatePrior: item.lastDatePrior,
        exDate: item.exDate,
        paymentDate: item.paymentDate,
      }));
    const totalPerShare = last12Months
      .reduce((sum, item) => sum.plus(item.ratePerShare), dec(0))
      .toString();
    return { last12Months, totalPerShare, events: value.events.slice(0, MAX_CORPORATE_EVENTS) };
  }
}
