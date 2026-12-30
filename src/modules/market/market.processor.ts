import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import type { Job } from "bullmq";
import { type FetchPricesJobData, MarketJob, QueueName } from "@/infra/queue";
import {
  FetchPricesJob,
  type FetchPricesResult,
  type ForeignQuotesRefreshResult,
  RefreshForeignQuotesJob,
} from "./prices";
import {
  type CatalogSyncResult,
  MarketJobsService,
  type QuotesRefreshResult,
  type ReferenceRatesSyncResult,
} from "./market-jobs.service";

/**
 * Jobs em paralelo: a tela espera alguns segundos pelo `fetch-prices`, que não pode ficar atrás do
 * catálogo nem das atualizações periódicas. As cotas das fontes são controladas fora da fila.
 */
const CONCURRENCY = 5;

/** Consumidor da fila `market`. Registrado só no worker. */
@Processor(QueueName.MARKET, { concurrency: CONCURRENCY })
export class MarketProcessor extends WorkerHost {
  private readonly logger = new Logger(MarketProcessor.name);

  constructor(
    private readonly jobs: MarketJobsService,
    private readonly fetchPrices: FetchPricesJob,
    private readonly refreshForeign: RefreshForeignQuotesJob,
  ) {
    super();
  }

  async process(
    job: Job,
  ): Promise<
    | CatalogSyncResult
    | QuotesRefreshResult
    | ReferenceRatesSyncResult
    | FetchPricesResult
    | ForeignQuotesRefreshResult
  > {
    switch (job.name) {
      case MarketJob.SYNC_ASSET_CATALOG: {
        const result = await this.jobs.syncCatalog();
        this.logger.log({ jobId: job.id, ...result }, "catálogo de ativos sincronizado");
        return result;
      }
      case MarketJob.REFRESH_QUOTES:
        return this.jobs.refreshTrackedQuotes();
      case MarketJob.SYNC_REFERENCE_RATES: {
        const result = await this.jobs.syncReferenceRates();
        this.logger.log({ jobId: job.id, ...result }, "taxas de referência sincronizadas");
        return result;
      }
      case MarketJob.REFRESH_FOREIGN_QUOTES: {
        const result = await this.refreshForeign.run();
        this.logger.log({ jobId: job.id, ...result }, "cotações dos EUA atualizadas");
        return result;
      }
      case MarketJob.FETCH_PRICES:
        return this.fetchPrices.run(job.data as FetchPricesJobData);
      default:
        throw new Error(`job desconhecido na fila ${QueueName.MARKET}: ${job.name}`);
    }
  }
}
