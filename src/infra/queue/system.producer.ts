import { InjectQueue } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import type { Job, Queue } from "bullmq";
import { type PingJobData, QueueName, SystemJob } from "./queue-names";

/** Producer da fila `system`. Pode ser usado pelo processo HTTP ou pelo worker. */
@Injectable()
export class SystemQueueProducer {
  constructor(@InjectQueue(QueueName.SYSTEM) private readonly queue: Queue<PingJobData>) {}

  ping(): Promise<Job<PingJobData>> {
    return this.queue.add(SystemJob.PING, { requestedAt: new Date().toISOString() });
  }
}
