import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import type { Job } from "bullmq";
import { type PingJobData, QueueName, SystemJob } from "./queue-names";

/**
 * Consumidor da fila `system`. Registrado só no WorkerModule: o processo HTTP produz jobs,
 * mas nunca consome.
 */
@Processor(QueueName.SYSTEM)
export class SystemProcessor extends WorkerHost {
  private readonly logger = new Logger(SystemProcessor.name);

  process(job: Job<PingJobData>): Promise<{ pong: true; requestedAt: string }> {
    switch (job.name) {
      case SystemJob.PING:
        this.logger.log({ jobId: job.id, requestedAt: job.data.requestedAt }, "pong");
        return Promise.resolve({ pong: true, requestedAt: job.data.requestedAt });
      default:
        throw new Error(`job desconhecido na fila ${QueueName.SYSTEM}: ${job.name}`);
    }
  }
}
