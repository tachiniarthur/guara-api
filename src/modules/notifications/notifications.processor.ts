import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import type { Job } from "bullmq";
import {
  type CheckPushReceiptsJobData,
  NotificationJob,
  QueueName,
  type SendNotificationJobData,
} from "@/infra/queue";
import { DeliveryService } from "./delivery.service";

/** Consumidor da fila `notifications`. Registrado só no worker. */
@Processor(QueueName.NOTIFICATIONS)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(private readonly delivery: DeliveryService) {
    super();
  }

  async process(job: Job<SendNotificationJobData | CheckPushReceiptsJobData>): Promise<unknown> {
    switch (job.name) {
      case NotificationJob.SEND: {
        const { notificationId } = job.data as SendNotificationJobData;
        const isLastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        const result = await this.delivery.deliver(notificationId, isLastAttempt);
        if (result.status === "missing") {
          this.logger.warn({ jobId: job.id }, "notificação não existe (transação desfeita?)");
        }
        return result;
      }
      case NotificationJob.CHECK_PUSH_RECEIPTS:
        return this.delivery.checkReceipts((job.data as CheckPushReceiptsJobData).deliveryId);
      default:
        throw new Error(`job desconhecido na fila ${QueueName.NOTIFICATIONS}: ${job.name}`);
    }
  }
}
