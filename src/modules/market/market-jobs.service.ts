import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import { BcbSgsClient, BrapiClient, SGS_SERIES, isUpstreamError } from "@/integrations";
import { addDaysToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import type { AssetType } from "@/shared/schemas";
import { REFERENCE_RATE_STALE_HOURS, type ReferenceRateSeries } from "@/shared/simulations";
import { isQuoteWindow } from "./market-ttl";
import { MarketRepository } from "./market.repository";
import { QuotedSymbolsRegistry } from "./quoted-symbols.registry";
import { QuotesService } from "./quotes.service";

/**
 * Se a lista nova vier com menos da metade dos ativos de hoje, é mais provável uma resposta
 * incompleta da fonte do que metade da bolsa ter saído: atualiza, mas não desativa ninguém.
 */
const MIN_CATALOG_RATIO = 0.5;

/**
 * Série do SGS de cada taxa de referência e quantos dias para trás buscar o último valor: o
 * CDI e a Selic saem todo dia útil; o IPCA de 12 meses sai uma vez por mês, com atraso.
 */
const REFERENCE_RATE_SOURCES: Record<ReferenceRateSeries, { code: number; days: number }> = {
  cdi: { code: SGS_SERIES.CDI_ANNUALIZED, days: 30 },
  selic_target: { code: SGS_SERIES.SELIC_TARGET, days: 30 },
  ipca_12m: { code: SGS_SERIES.IPCA_12_MONTHS, days: 120 },
};

export interface ReferenceRatesSyncResult {
  updated: ReferenceRateSeries[];
  /** Fonte fora do ar ou sem dado na janela: a linha fica com o último valor salvo. */
  failed: ReferenceRateSeries[];
}

export interface CatalogSyncResult {
  upserted: number;
  deactivated: number;
  deactivationSkipped: boolean;
}

export interface QuotesRefreshResult {
  tracked: number;
  refreshed: number;
}

/** Trabalho dos jobs da fila `market`, no worker (conexão de serviço, sem RLS). */
@Injectable()
export class MarketJobsService {
  private readonly logger = new Logger(MarketJobsService.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: MarketRepository,
    private readonly brapi: BrapiClient,
    private readonly sgs: BcbSgsClient,
    private readonly quotes: QuotesService,
    private readonly registry: QuotedSymbolsRegistry,
  ) {}

  async syncCatalog(now = new Date()): Promise<CatalogSyncResult> {
    const entries = await this.brapi.listCatalog();
    if (entries.length === 0) throw new Error("a lista de tickers da Brapi veio vazia");

    return this.serviceDb.db.transaction(async (tx) => {
      const activeBefore = await this.repository.countActive(tx);
      await this.repository.upsertCatalog(tx, entries, now);
      if (entries.length < activeBefore * MIN_CATALOG_RATIO) {
        this.logger.warn(
          { received: entries.length, activeBefore },
          "lista de tickers muito menor que o catálogo; nenhum ativo desativado",
        );
        return { upserted: entries.length, deactivated: 0, deactivationSkipped: true };
      }
      const deactivated = await this.repository.deactivateMissing(tx, now);
      return { upserted: entries.length, deactivated, deactivationSkipped: false };
    });
  }

  async isCatalogEmpty(): Promise<boolean> {
    const count = await this.serviceDb.db.transaction((tx) => this.repository.countActive(tx));
    return count === 0;
  }

  /**
   * Atualiza as cotações dos tickers acompanhados e avisa os ouvintes. Ações só durante o
   * pregão (e um ciclo depois do fechamento); cripto, sempre.
   */
  async refreshTrackedQuotes(now = new Date()): Promise<QuotesRefreshResult> {
    const symbols = await this.registry.collect();
    if (symbols.length === 0) return { tracked: 0, refreshed: 0 };

    const assets = await this.serviceDb.db.transaction((tx) =>
      this.repository.findBySymbols(tx, symbols),
    );
    const inWindow = isQuoteWindow(now, this.quotes.refreshSeconds);
    const targets = assets
      .filter((asset) => asset.isActive && (inWindow || asset.assetType === "crypto"))
      .map((asset) => ({ symbol: asset.symbol, assetType: asset.assetType as AssetType }));
    if (targets.length === 0) return { tracked: symbols.length, refreshed: 0 };

    const quotes = await this.quotes.refresh(targets, now);
    await this.registry.notify(quotes);
    return { tracked: symbols.length, refreshed: targets.length };
  }

  /**
   * Busca no SGS o último valor de cada taxa de referência e grava. Uma série que falha não
   * para as outras e não apaga o valor salvo; se todas falharem, o job falha (e tenta de novo).
   */
  async syncReferenceRates(now = new Date()): Promise<ReferenceRatesSyncResult> {
    const today = dayKeyInSaoPaulo(now);
    const result: ReferenceRatesSyncResult = { updated: [], failed: [] };
    for (const [series, source] of Object.entries(REFERENCE_RATE_SOURCES) as Array<
      [ReferenceRateSeries, { code: number; days: number }]
    >) {
      try {
        const points = await this.sgs.getSeries(
          source.code,
          addDaysToDayKey(today, -source.days),
          today,
        );
        const last = points.at(-1);
        if (!last) {
          this.logger.warn({ series }, "taxa de referência sem dado na janela");
          result.failed.push(series);
          continue;
        }
        await this.serviceDb.db.transaction((tx) =>
          this.repository.upsertReferenceRate(tx, {
            series,
            valuePct: last.value,
            referenceDate: last.date,
            syncedAt: now,
          }),
        );
        result.updated.push(series);
      } catch (error) {
        if (!isUpstreamError(error)) throw error;
        this.logger.warn(
          { series, kind: error.kind, status: error.status },
          "taxa de referência indisponível",
        );
        result.failed.push(series);
      }
    }
    if (result.updated.length === 0) {
      throw new Error(`nenhuma taxa de referência atualizada (${result.failed.join(", ")})`);
    }
    return result;
  }

  /** Falta alguma taxa ou a última sincronização já passou de um dia. */
  async referenceRatesNeedSync(now = new Date()): Promise<boolean> {
    const rates = await this.serviceDb.db.transaction((tx) =>
      this.repository.listReferenceRates(tx),
    );
    const freshSince = now.getTime() - (REFERENCE_RATE_STALE_HOURS / 2) * 3_600_000;
    return (
      Object.keys(REFERENCE_RATE_SOURCES).some(
        (series) => !rates.some((rate) => rate.series === series),
      ) || rates.some((rate) => rate.syncedAt.getTime() < freshSince)
    );
  }
}
