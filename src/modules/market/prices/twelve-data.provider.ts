import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import {
  TWELVE_DATA_CREDITS,
  TwelveDataClient,
  type TwelveDataQuote,
  type TwelveDataSymbol,
  type UsMicCode,
  isUpstreamError,
  isUsMicCode,
} from "@/integrations";
import { UsPriceProvider } from "./access";
import { dec } from "@/shared/finance";
import { CreditBudgetService } from "./credit-budget.service";
import type { PriceFetchOptions, PriceQuote, PriceTarget } from "./price-provider";
import { priceKey } from "./price-provider";
import { type PriceCacheRow, PricesRepository } from "./prices.repository";
import { isUsQuoteFresh } from "./us-quote-freshness";

/** Esperas antes de repetir depois de um 429 (o worker repete; a API serve o cache). */
export const RATE_LIMIT_BACKOFF_MS = [2_000, 4_000, 8_000];

export type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Preço salvo; a linha sem preço (a fonte não conhecia o ativo) vira `null`. */
export function fromCache(row: PriceCacheRow): PriceQuote | null {
  if (row.price === null) return null;
  // `numeric` volta com as casas da coluna ("350.7900000000"): devolve o decimal enxuto.
  const plain = (value: string | null) => (value === null ? null : dec(value).toString());
  return {
    symbol: row.symbol,
    micCode: row.micCode,
    price: plain(row.price),
    previousClose: plain(row.previousClose),
    changePercent: row.changePct === null ? null : dec(row.changePct).toFixed(2),
    currency: row.currency,
    asOf: row.asOf,
    fetchedAt: row.fetchedAt,
    source: "twelve_data",
    delayed: row.delayed,
  };
}

type FetchResult =
  { kind: "quote"; quote: TwelveDataQuote | null } | { kind: "over_budget" } | { kind: "failed" };

/**
 * Ações e ETFs dos EUA pela Twelve Data, com o preço guardado em `asset_price_cache`. Cada busca
 * reserva crédito antes (`CreditBudgetService`); sem crédito, sem chave ou com a fonte fora do
 * ar, serve o último preço salvo (com `fetchedAt` dele) ou `null`.
 */
@Injectable()
export class TwelveDataPriceProvider extends UsPriceProvider {
  private readonly logger = new Logger(TwelveDataPriceProvider.name);
  private sleep: Sleep = realSleep;

  constructor(
    private readonly client: TwelveDataClient,
    private readonly budget: CreditBudgetService,
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: PricesRepository,
  ) {
    super();
  }

  /** Só para os testes: troca a espera entre as tentativas. */
  useSleep(sleep: Sleep): void {
    this.sleep = sleep;
  }

  async getQuotes(
    targets: PriceTarget[],
    now: Date,
    options: PriceFetchOptions = {},
  ): Promise<Map<string, PriceQuote | null>> {
    const result = new Map<string, PriceQuote | null>();
    const wanted = new Map<string, { symbol: string; micCode: UsMicCode }>();
    for (const target of targets) {
      const key = priceKey(target.symbol, target.micCode);
      if (isUsMicCode(target.micCode))
        wanted.set(key, { symbol: target.symbol, micCode: target.micCode });
      else result.set(key, null);
    }
    if (wanted.size === 0) return result;

    const cached = new Map(
      (await this.repository.findCachedPrices(this.serviceDb.db, [...wanted.values()])).map(
        (row) => [priceKey(row.symbol, row.micCode), row],
      ),
    );
    let budgetLeft = this.client.configured;
    for (const [key, target] of wanted) {
      const row = cached.get(key);
      if (row && isUsQuoteFresh(row.fetchedAt, now)) {
        result.set(key, fromCache(row));
        continue;
      }
      const fetched = budgetLeft
        ? await this.fetch(target, now, options)
        : ({ kind: "over_budget" } as const);
      if (fetched.kind === "quote") {
        result.set(key, await this.save(target, fetched.quote, now));
        continue;
      }
      if (fetched.kind === "over_budget") budgetLeft = false;
      // Sem crédito ou fonte fora do ar: o último preço conhecido, se houver.
      result.set(key, row ? fromCache(row) : null);
    }
    return result;
  }

  /** Ações e ETFs com esse ticker nos EUA (1 crédito). Sem crédito ou fonte fora: `null`. */
  async search(symbol: string, now = new Date()): Promise<TwelveDataSymbol[] | null> {
    if (!this.client.configured) return null;
    if (!(await this.budget.reserve("twelve_data", TWELVE_DATA_CREDITS.symbolSearch, now))) {
      return null;
    }
    try {
      return await this.client.searchSymbol(symbol);
    } catch (error) {
      if (!isUpstreamError(error)) throw error;
      if (error.kind === "rate_limited") await this.budget.exhaustMinute("twelve_data", now);
      this.logger.warn({ kind: error.kind, status: error.status }, "busca de ativo indisponível");
      return null;
    }
  }

  private async fetch(
    target: { symbol: string; micCode: UsMicCode },
    now: Date,
    options: PriceFetchOptions,
  ): Promise<FetchResult> {
    const retries = options.retryOnRateLimit ? RATE_LIMIT_BACKOFF_MS : [];
    for (let attempt = 0; ; attempt += 1) {
      // Depois de esperar, a janela é a do relógio, não a do início da busca.
      const at = attempt === 0 ? now : new Date();
      if (!(await this.budget.reserve("twelve_data", TWELVE_DATA_CREDITS.quote, at))) {
        return { kind: "over_budget" };
      }
      try {
        return { kind: "quote", quote: await this.client.getQuote(target.symbol, target.micCode) };
      } catch (error) {
        if (!isUpstreamError(error)) throw error;
        if (error.kind === "rate_limited") {
          await this.budget.exhaustMinute("twelve_data", at);
          const wait = retries[attempt];
          if (wait !== undefined) {
            // A janela do minuto ficou cheia: espera o próximo minuto (e a folga da tentativa).
            await this.sleep(Math.max(wait, 60_000 - (Date.now() % 60_000)));
            continue;
          }
          return { kind: "over_budget" };
        }
        this.logger.warn(
          { kind: error.kind, status: error.status, symbol: target.symbol },
          "cotação dos EUA indisponível; servindo a última conhecida",
        );
        return { kind: "failed" };
      }
    }
  }

  private async save(
    target: { symbol: string; micCode: UsMicCode },
    quote: TwelveDataQuote | null,
    now: Date,
  ): Promise<PriceQuote | null> {
    const row = {
      symbol: target.symbol,
      micCode: target.micCode,
      currency: quote?.currency ?? "USD",
      price: quote?.price ?? null,
      previousClose: quote?.previousClose ?? null,
      changePct: quote?.changePercent ?? null,
      asOf: quote?.asOf ?? null,
      source: "twelve_data" as const,
      // Plano gratuito: tempo real para os EUA (página de preços da Twelve Data, 2026-11).
      delayed: false,
      fetchedAt: now,
    };
    await this.repository.upsertCachedPrice(this.serviceDb.db, row);
    if (row.price === null) return null;
    return {
      symbol: row.symbol,
      micCode: row.micCode,
      price: row.price,
      previousClose: row.previousClose,
      changePercent: row.changePct,
      currency: row.currency,
      asOf: row.asOf,
      fetchedAt: now,
      source: "twelve_data",
      delayed: false,
    };
  }
}
