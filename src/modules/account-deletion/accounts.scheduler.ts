import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, type OnApplicationBootstrap } from "@nestjs/common";
import type { Queue } from "bullmq";
import { AppConfig } from "@/config";
import { AccountsJob, QueueName } from "@/infra/queue";
import { APP_TIME_ZONE } from "@/shared/dates";

/** Uma vez por dia, às 3h de São Paulo. */
const CLEANUP_CRON = "0 3 * * *";

/** Agenda o `cleanup-unconfirmed-users` (desligado com `SCHEDULER_ENABLED=false`). */
@Injectable()
export class AccountsScheduler implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(QueueName.ACCOUNTS) private readonly queue: Queue,
    private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get("SCHEDULER_ENABLED")) return;
    await this.queue.upsertJobScheduler(
      AccountsJob.CLEANUP_UNCONFIRMED,
      { pattern: CLEANUP_CRON, tz: APP_TIME_ZONE },
      {
        name: AccountsJob.CLEANUP_UNCONFIRMED,
        opts: { attempts: 3, backoff: { type: "exponential", delay: 60_000 } },
      },
    );
  }
}
