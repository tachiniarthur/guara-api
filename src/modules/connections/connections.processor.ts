import { Processor, WorkerHost } from "@nestjs/bullmq";
import type { Job } from "bullmq";
import { ConnectionsJob, QueueName } from "@/infra/queue";
import { type ConsentCheckResult, ConsentExpiryService } from "./consent-expiry.service";

/** Consumidor da fila `connections`. Registrado só no worker. */
@Processor(QueueName.CONNECTIONS)
export class ConnectionsProcessor extends WorkerHost {
  constructor(private readonly consents: ConsentExpiryService) {
    super();
  }

  async process(job: Job): Promise<ConsentCheckResult> {
    switch (job.name) {
      case ConnectionsJob.CHECK_CONSENTS:
        return this.consents.run();
      default:
        throw new Error(`job desconhecido na fila ${QueueName.CONNECTIONS}: ${job.name}`);
    }
  }
}
