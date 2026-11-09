import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import type { Queue } from "bullmq";
import { AppConfig } from "@/config";
import { MarketJob, QueueName } from "@/infra/queue";
import { APP_TIME_ZONE, dayKeyInSaoPaulo } from "@/shared/dates";
import { MarketJobsService } from "./market-jobs.service";
import { REFRESH_FOREIGN_QUOTES_EVERY_MS } from "./prices";
import { QuotesService } from "./quotes.service";

/** Catálogo todo dia às 7h de São Paulo, antes do pregão. */
const CATALOG_CRON = "0 7 * * *";
/** Taxas de referência às 9h30: o CDI do dia útil anterior sai pela manhã. */
const REFERENCE_RATES_CRON = "30 9 * * *";

/**
 * Agenda os jobs recorrentes da fila `market` na subida do worker (desligado com
 * `SCHEDULER_ENABLED=false`). `upsertJobScheduler` é idempotente: vários workers subindo não
 * duplicam a agenda. Com o catálogo vazio, ou com taxa de referência faltando ou velha,
 * sincroniza na hora.
 */
@Injectable()
export class MarketScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(MarketScheduler.name);

  constructor(
    @InjectQueue(QueueName.MARKET) private readonly queue: Queue,
    private readonly config: AppConfig,
    private readonly quotes: QuotesService,
    private readonly jobs: MarketJobsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get("SCHEDULER_ENABLED")) return;
    await this.queue.upsertJobScheduler(
      MarketJob.REFRESH_QUOTES,
      { every: this.quotes.refreshSeconds * 1000 },
      { name: MarketJob.REFRESH_QUOTES, opts: { attempts: 1 } },
    );
    // Cotações dos EUA das posições: idempotente por janela (o scheduler não duplica).
    await this.queue.upsertJobScheduler(
      MarketJob.REFRESH_FOREIGN_QUOTES,
      { every: REFRESH_FOREIGN_QUOTES_EVERY_MS },
      { name: MarketJob.REFRESH_FOREIGN_QUOTES, opts: { attempts: 1 } },
    );
    await this.queue.upsertJobScheduler(
      MarketJob.SYNC_ASSET_CATALOG,
      { pattern: CATALOG_CRON, tz: APP_TIME_ZONE },
      { name: MarketJob.SYNC_ASSET_CATALOG },
    );
    await this.queue.upsertJobScheduler(
      MarketJob.SYNC_REFERENCE_RATES,
      { pattern: REFERENCE_RATES_CRON, tz: APP_TIME_ZONE },
      { name: MarketJob.SYNC_REFERENCE_RATES },
    );
    if (await this.jobs.referenceRatesNeedSync()) {
      await this.queue.add(
        MarketJob.SYNC_REFERENCE_RATES,
        {},
        { jobId: `${MarketJob.SYNC_REFERENCE_RATES}-boot-${dayKeyInSaoPaulo(new Date())}` },
      );
    }
    if (await this.jobs.isCatalogEmpty()) {
      this.logger.log("catálogo de ativos vazio; sincronizando agora");
      await this.queue.add(
        MarketJob.SYNC_ASSET_CATALOG,
        {},
        { jobId: `${MarketJob.SYNC_ASSET_CATALOG}-boot-${dayKeyInSaoPaulo(new Date())}` },
      );
    }
  }
}
