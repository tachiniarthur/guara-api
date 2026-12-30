import { Processor, WorkerHost } from "@nestjs/bullmq";
import type { Job } from "bullmq";
import {
  type ApplyCategoryRuleJobData,
  QueueName,
  SpendingJob,
  type TransactionsSyncedJobData,
} from "@/infra/queue";
import { SpendingDetectionService } from "./spending-detection.service";

/**
 * Consumidor único da fila `spending` (um job só chega a um processor da fila; por isso os
 * detectores de gastos rodam todos daqui). Registrado só no worker.
 */
@Processor(QueueName.SPENDING)
export class SpendingProcessor extends WorkerHost {
  constructor(private readonly detection: SpendingDetectionService) {
    super();
  }

  async process(job: Job): Promise<unknown> {
    switch (job.name) {
      case SpendingJob.TRANSACTIONS_SYNCED:
        return this.detection.detectInSynced(job.data as TransactionsSyncedJobData);
      case SpendingJob.APPLY_CATEGORY_RULE:
        return this.detection.applyCategoryRule(job.data as ApplyCategoryRuleJobData);
      default:
        throw new Error(`job desconhecido na fila ${QueueName.SPENDING}: ${job.name}`);
    }
  }
}
