import { InjectQueue } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import type { Queue } from "bullmq";
import type { DbExecutor } from "@/infra/database";
import { NotificationJob, QueueName, type SendNotificationJobData } from "@/infra/queue";
import {
  type NotificationData,
  type NotificationType,
  renderNotification,
} from "@/shared/notifications";
import { InboxRepository } from "./inbox.repository";

/** Pedido de notificação: o tipo amarra o formato de `data`. */
export type NotifyInput = {
  [T in NotificationType]: {
    type: T;
    data: NotificationData[T];
    /**
     * Torna a chamada idempotente: a mesma chave para o mesmo usuário devolve a notificação
     * já criada, sem enfileirar de novo (ex.: `price-alert:{alertId}:{disparo}`).
     */
    dedupeKey?: string;
  };
}[NotificationType];

export interface NotifyResult {
  id: string;
  created: boolean;
}

/** jobId da entrega. BullMQ não aceita `:` em id próprio. */
export const sendJobId = (notificationId: string) => `notification-${notificationId}`;

/**
 * `notify()`: grava na inbox (texto pt-BR já renderizado) e enfileira a entrega por push e
 * e-mail. Funciona nos dois processos e pode ser chamado dentro de uma transação, com o
 * executor dela: a linha só aparece para o worker depois do commit, e o job tenta de novo até
 * ela aparecer (se a transação for desfeita, o job desiste na última tentativa).
 */
@Injectable()
export class Notifier {
  constructor(
    private readonly inbox: InboxRepository,
    @InjectQueue(QueueName.NOTIFICATIONS)
    private readonly queue: Queue<SendNotificationJobData>,
  ) {}

  async notify(db: DbExecutor, userId: string, input: NotifyInput): Promise<NotifyResult> {
    const rendered = renderNotification(input.type, input.data as never);
    const row = await this.inbox.insert(db, {
      userId,
      type: input.type,
      title: rendered.title,
      body: rendered.body,
      data: input.data,
      dedupeKey: input.dedupeKey ?? null,
    });
    if (!row) {
      const existing = await this.inbox.findByDedupeKey(db, userId, input.dedupeKey!);
      return { id: existing!.id, created: false };
    }
    await this.queue.add(
      NotificationJob.SEND,
      { notificationId: row.id },
      { jobId: sendJobId(row.id) },
    );
    return { id: row.id, created: true };
  }
}
