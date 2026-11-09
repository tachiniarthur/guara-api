import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { TwelveDataClient } from "@/integrations";
import { CreditBudgetService } from "./credit-budget.service";
import { ForeignListingsRegistry, dedupeListings } from "./foreign-listings.registry";
import { FxRatesService } from "./fx-rates.service";
import { priceKey } from "./price-provider";
import { PricesRepository } from "./prices.repository";
import { TwelveDataPriceProvider } from "./twelve-data.provider";
import { isUsQuoteFresh } from "./us-quote-freshness";
import { UsQuotesLicense } from "./us-quotes-license";

/** A cada 15 minutos (no pregão, o que venceu; fora dele, só o fechamento, uma vez). */
export const REFRESH_FOREIGN_QUOTES_EVERY_MS = 15 * 60 * 1000;

export interface ForeignQuotesRefreshResult {
  /** Pares (ticker, bolsa) distintos nas posições e nas outras fontes (alertas). */
  held: number;
  /** Quantos estavam vencidos no cache. */
  due: number;
  /** Quantos foram buscados (cabia crédito). */
  fetched: number;
  /** Créditos que sobraram no dia. */
  creditsLeft: number;
}

/**
 * Job `refresh-foreign-quotes` (worker): atualiza só os pares distintos que estão em posições e
 * nas fontes do `ForeignListingsRegistry`, como os alertas ativos (com a licença `dev`, só dos
 * usuários liberados). Depois avisa os ouvintes (disparo dos alertas). Busca primeiro os mais antigos e para no
 * teto diário de créditos; o resto fica para a próxima rodada. Também mantém o dólar do momento.
 */
@Injectable()
export class RefreshForeignQuotesJob {
  private readonly logger = new Logger(RefreshForeignQuotesJob.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: PricesRepository,
    private readonly client: TwelveDataClient,
    private readonly twelveData: TwelveDataPriceProvider,
    private readonly budget: CreditBudgetService,
    private readonly fx: FxRatesService,
    private readonly license: UsQuotesLicense,
    private readonly registry: ForeignListingsRegistry,
  ) {}

  async run(now = new Date()): Promise<ForeignQuotesRefreshResult> {
    const db = this.serviceDb.db;
    await this.budget.purgeOld(now);
    const held = dedupeListings([
      ...(await this.repository.listHeldForeignListings(db, this.license.allowlist)),
      ...(await this.registry.collect()),
    ]);
    const result: ForeignQuotesRefreshResult = {
      held: held.length,
      due: 0,
      fetched: 0,
      creditsLeft: await this.budget.remainingToday("twelve_data", now),
    };
    if (held.length === 0) return result;
    if (this.fx.available) await this.fx.current("USD-BRL", now);
    if (!this.client.configured) return result;

    const cached = new Map(
      (await this.repository.findCachedPrices(db, held)).map((row) => [
        priceKey(row.symbol, row.micCode),
        row.fetchedAt,
      ]),
    );
    // Vencidos, do que nunca foi buscado para o mais antigo: o rodízio é justo quando a cota
    // não dá para todos.
    const due = held
      .map((listing) => ({
        listing,
        fetchedAt: cached.get(priceKey(listing.symbol, listing.micCode)),
      }))
      .filter(({ fetchedAt }) => !fetchedAt || !isUsQuoteFresh(fetchedAt, now))
      .sort((a, b) => (a.fetchedAt?.getTime() ?? 0) - (b.fetchedAt?.getTime() ?? 0))
      .map(({ listing }) => listing);
    result.due = due.length;
    const batch = due.slice(0, result.creditsLeft);
    if (batch.length > 0) {
      const quotes = await this.twelveData.getQuotes(batch, now, { retryOnRateLimit: true });
      await this.registry.notify(quotes);
    }
    const left = await this.budget.remainingToday("twelve_data", now);
    result.fetched = result.creditsLeft - left;
    result.creditsLeft = left;
    if (batch.length < due.length) {
      this.logger.warn(
        { due: due.length, fetched: result.fetched },
        "cota diária de cotações dos EUA não cobre todas as posições",
      );
    }
    return result;
  }
}
