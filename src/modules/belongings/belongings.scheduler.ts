import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, type OnApplicationBootstrap } from "@nestjs/common";
import type { Queue } from "bullmq";
import { AppConfig } from "@/config";
import { BelongingsJob, QueueName } from "@/infra/queue";
import { APP_TIME_ZONE } from "@/shared/dates";

/**
 * Valores da FIPE todo dia 3, às 6h de São Paulo: a FIPE publica a tabela do mês nos primeiros
 * dias. PROVISÓRIO (dia e hora).
 */
const FIPE_REFRESH_CRON = "0 6 3 * *";

/**
 * Agenda o job mensal da fila `belongings` na subida do worker (desligado com
 * `SCHEDULER_ENABLED=false`). `upsertJobScheduler` é idempotente.
 */
@Injectable()
export class BelongingsScheduler implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(QueueName.BELONGINGS) private readonly queue: Queue,
    private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get("SCHEDULER_ENABLED")) return;
    await this.queue.upsertJobScheduler(
      BelongingsJob.REFRESH_FIPE_VALUES,
      { pattern: FIPE_REFRESH_CRON, tz: APP_TIME_ZONE },
      { name: BelongingsJob.REFRESH_FIPE_VALUES },
    );
  }
}
