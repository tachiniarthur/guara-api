import { InjectQueue } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import type { Queue } from "bullmq";
import { QueueName, SpendingJob, type TransactionsSyncedJobData } from "@/infra/queue";

/** Lançamentos por job, para um sync grande não virar um job gigante. */
const BATCH = 1_000;

/**
 * Contrato C1: avisa os detectores de gastos (fila `spending`) que lançamentos de um usuário
 * foram gravados. O sync (E02) chama depois de gravar; o seed de desenvolvimento também.
 */
@Injectable()
export class TransactionsSyncedProducer {
  constructor(@InjectQueue(QueueName.SPENDING) private readonly queue: Queue) {}

  async enqueue(data: TransactionsSyncedJobData): Promise<void> {
    for (let start = 0; start < data.transactionIds.length; start += BATCH) {
      await this.queue.add(SpendingJob.TRANSACTIONS_SYNCED, {
        ...data,
        transactionIds: data.transactionIds.slice(start, start + BATCH),
      } satisfies TransactionsSyncedJobData);
    }
  }
}
