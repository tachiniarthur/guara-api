import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import type { Job } from "bullmq";
import { MarketJob, QueueName } from "@/infra/queue";
import {
  type CatalogSyncResult,
  MarketJobsService,
  type QuotesRefreshResult,
  type ReferenceRatesSyncResult,
} from "./market-jobs.service";

/** Consumidor da fila `market`. Registrado só no worker. */
@Processor(QueueName.MARKET)
export class MarketProcessor extends WorkerHost {
  private readonly logger = new Logger(MarketProcessor.name);

  constructor(private readonly jobs: MarketJobsService) {
    super();
  }

  async process(
    job: Job,
  ): Promise<CatalogSyncResult | QuotesRefreshResult | ReferenceRatesSyncResult> {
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
      default:
        throw new Error(`job desconhecido na fila ${QueueName.MARKET}: ${job.name}`);
    }
  }
}
