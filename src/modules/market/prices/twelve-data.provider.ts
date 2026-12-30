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

const MINUTE_MS = 60_000;
/** Quanto uma busca de fundo espera por novos minutos de cota; menos que o intervalo do job. */
const MAX_BACKGROUND_WAIT_MS = 10 * MINUTE_MS;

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

/** Uma chamada a `getQuotes`: o relógio dela e se pode esperar pela cota. */
interface FetchRun {
  isBackground: boolean;
  /** `now` mais o tempo que já passou: a cota é da janela do momento, não a do início da busca. */
  clock: () => Date;
  /** Depois disso, o que faltar fica para a próxima rodada. */
  deadline: Date;
}

function startRun(now: Date, isBackground: boolean): FetchRun {
  const startedAt = Date.now();
  return {
    isBackground,
    clock: () => new Date(now.getTime() + Date.now() - startedAt),
    deadline: new Date(now.getTime() + MAX_BACKGROUND_WAIT_MS),
  };
}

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

  /** Só para os testes: troca a espera pelo próximo minuto. */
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
    const run = startRun(now, options.background ?? false);
    let budgetLeft = this.client.configured;
    for (const [key, target] of wanted) {
      const row = cached.get(key);
      if (row && isUsQuoteFresh(row.fetchedAt, now)) {
        result.set(key, fromCache(row));
        continue;
      }
      const fetched = budgetLeft
        ? await this.fetch(target, run)
        : ({ kind: "over_budget" } as const);
      if (fetched.kind === "quote") {
        result.set(key, await this.save(target, fetched.quote, run.clock()));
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
    run: FetchRun,
  ): Promise<FetchResult> {
    for (;;) {
      const at = run.clock();
      const reserved = await this.budget.reserve("twelve_data", TWELVE_DATA_CREDITS.quote, at, {
        background: run.isBackground,
      });
      if (!reserved) {
        if (await this.waitNextMinute(run)) continue;
        return { kind: "over_budget" };
      }
      try {
        return { kind: "quote", quote: await this.client.getQuote(target.symbol, target.micCode) };
      } catch (error) {
        if (!isUpstreamError(error)) throw error;
        if (error.kind === "rate_limited") {
          await this.budget.exhaustMinute("twelve_data", at);
          if (await this.waitNextMinute(run)) continue;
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

  /**
   * A cota do minuto acabou: a busca de fundo espera o próximo. `false` = não adianta ou não pode
   * esperar (tela esperando, cota do dia gasta ou prazo da rodada no fim).
   */
  private async waitNextMinute(run: FetchRun): Promise<boolean> {
    if (!run.isBackground) return false;
    const at = run.clock();
    const wait = MINUTE_MS - (at.getTime() % MINUTE_MS);
    if (at.getTime() + wait > run.deadline.getTime()) return false;
    if ((await this.budget.remainingToday("twelve_data", at)) < TWELVE_DATA_CREDITS.quote) {
      return false;
    }
    await this.sleep(wait);
    return true;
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
