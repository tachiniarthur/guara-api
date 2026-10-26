import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, type OnApplicationBootstrap } from "@nestjs/common";
import type { Queue } from "bullmq";
import { AppConfig } from "@/config";
import { QueueName, ReportsJob } from "@/infra/queue";
import { APP_TIME_ZONE } from "@/shared/dates";

/** Limpeza diária às 4h de São Paulo. */
const PURGE_CRON = "0 4 * * *";

/** Agenda o `purge-expired-reports` (desligado com `SCHEDULER_ENABLED=false`). */
@Injectable()
export class ReportsScheduler implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(QueueName.REPORTS) private readonly queue: Queue,
    private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get("SCHEDULER_ENABLED")) return;
    await this.queue.upsertJobScheduler(
      ReportsJob.PURGE_EXPIRED,
      { pattern: PURGE_CRON, tz: APP_TIME_ZONE },
      {
        name: ReportsJob.PURGE_EXPIRED,
        opts: { attempts: 3, backoff: { type: "exponential", delay: 60_000 } },
      },
    );
  }
}
