import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import type { Job } from "bullmq";
import { BelongingsJob, QueueName } from "@/infra/queue";
import { type FipeRefreshResult, FipeRefreshService } from "./fipe-refresh.service";

/** Consumidor da fila `belongings`. Registrado só no worker. */
@Processor(QueueName.BELONGINGS)
export class BelongingsProcessor extends WorkerHost {
  private readonly logger = new Logger(BelongingsProcessor.name);

  constructor(private readonly refresh: FipeRefreshService) {
    super();
  }

  async process(job: Job): Promise<FipeRefreshResult> {
    switch (job.name) {
      case BelongingsJob.REFRESH_FIPE_VALUES: {
        const result = await this.refresh.refreshAll();
        this.logger.log({ jobId: job.id, ...result }, "valores da FIPE atualizados");
        return result;
      }
      default:
        throw new Error(`job desconhecido na fila ${QueueName.BELONGINGS}: ${job.name}`);
    }
  }
}
