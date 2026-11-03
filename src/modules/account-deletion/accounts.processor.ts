import { Processor, WorkerHost } from "@nestjs/bullmq";
import type { Job } from "bullmq";
import { AccountsJob, QueueName } from "@/infra/queue";
import {
  type UnconfirmedCleanupResult,
  UnconfirmedCleanupService,
} from "./unconfirmed-cleanup.service";

/** Consumidor da fila `accounts`. Registrado só no worker. */
@Processor(QueueName.ACCOUNTS)
export class AccountsProcessor extends WorkerHost {
  constructor(private readonly cleanup: UnconfirmedCleanupService) {
    super();
  }

  async process(job: Job): Promise<UnconfirmedCleanupResult> {
    switch (job.name) {
      case AccountsJob.CLEANUP_UNCONFIRMED:
        return this.cleanup.run();
      default:
        throw new Error(`job desconhecido na fila ${QueueName.ACCOUNTS}: ${job.name}`);
    }
  }
}
