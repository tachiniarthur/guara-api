import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, type OnApplicationBootstrap, type OnModuleInit } from "@nestjs/common";
import type { Queue } from "bullmq";
import { AppConfig } from "@/config";
import { ServiceDatabase } from "@/infra/database";
import { PortfolioJob, QueueName } from "@/infra/queue";
import { ForeignListingsRegistry, UsQuotesLicense } from "@/modules/market/prices";
import { QuotedSymbolsRegistry } from "@/modules/market/quoted-symbols.registry";
import { APP_TIME_ZONE } from "@/shared/dates";
import { InvestmentsRepository } from "./investments.repository";

/** Foto diária às 21h de São Paulo: depois do fechamento do pregão e do after-market. */
const SNAPSHOT_CRON = "0 21 * * *";

/**
 * Liga a carteira ao worker: os tickers das posições entram no `refresh-quotes`, e o
 * `snapshot-portfolio` é agendado (desligado com `SCHEDULER_ENABLED=false`).
 */
@Injectable()
export class PortfolioScheduler implements OnModuleInit, OnApplicationBootstrap {
  constructor(
    @InjectQueue(QueueName.PORTFOLIO) private readonly queue: Queue,
    private readonly config: AppConfig,
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: InvestmentsRepository,
    private readonly registry: QuotedSymbolsRegistry,
    private readonly foreignRegistry: ForeignListingsRegistry,
    private readonly license: UsQuotesLicense,
  ) {}

  onModuleInit(): void {
    this.registry.registerSource("investments", () =>
      this.serviceDb.db.transaction((tx) => this.repository.listTrackedSymbols(tx)),
    );
    this.foreignRegistry.registerSource("investments", () =>
      this.serviceDb.db.transaction((tx) =>
        this.repository.listHeldForeignListings(tx, this.license.allowlist),
      ),
    );
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get("SCHEDULER_ENABLED")) return;
    await this.queue.upsertJobScheduler(
      PortfolioJob.SNAPSHOT,
      { pattern: SNAPSHOT_CRON, tz: APP_TIME_ZONE },
      {
        name: PortfolioJob.SNAPSHOT,
        opts: { attempts: 3, backoff: { type: "exponential", delay: 60_000 } },
      },
    );
  }
}
