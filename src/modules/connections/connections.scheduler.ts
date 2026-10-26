import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, type OnApplicationBootstrap } from "@nestjs/common";
import type { Queue } from "bullmq";
import { AppConfig } from "@/config";
import { ConnectionsJob, QueueName } from "@/infra/queue";
import { APP_TIME_ZONE } from "@/shared/dates";

/** Uma vez por dia, às 9h de São Paulo (aviso em horário comercial). */
const CHECK_CRON = "0 9 * * *";

/** Agenda o `check-consent-expiry` (desligado com `SCHEDULER_ENABLED=false`). */
@Injectable()
export class ConnectionsScheduler implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(QueueName.CONNECTIONS) private readonly queue: Queue,
    private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get("SCHEDULER_ENABLED")) return;
    await this.queue.upsertJobScheduler(
      ConnectionsJob.CHECK_CONSENTS,
      { pattern: CHECK_CRON, tz: APP_TIME_ZONE },
      {
        name: ConnectionsJob.CHECK_CONSENTS,
        opts: { attempts: 3, backoff: { type: "exponential", delay: 60_000 } },
      },
    );
  }
}
