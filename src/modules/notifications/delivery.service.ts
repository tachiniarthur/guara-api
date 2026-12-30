import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import type { Queue } from "bullmq";
import { ServiceDatabase } from "@/infra/database";
import { type CheckPushReceiptsJobData, NotificationJob, QueueName } from "@/infra/queue";
import {
  EmailClient,
  PushClient,
  type PushTicket,
  isRetryableUpstreamError,
  isUpstreamError,
} from "@/integrations";
import {
  NOTIFICATION_TEMPLATES,
  type NotificationCategory,
  type NotificationChannel,
  type NotificationType,
  renderNotification,
} from "@/shared/notifications";
import {
  DeliveryRepository,
  type DeliveryRow,
  type NotificationRow,
  type PushTicketRef,
} from "./delivery.repository";
import { NotificationsRepository, type NotificationSettingsRow } from "./notifications.repository";

/** A Expo recomenda consultar os recibos cerca de 15 min depois do envio. */
export const RECEIPTS_DELAY_MS = 15 * 60 * 1000;
const DEVICE_NOT_REGISTERED = "DeviceNotRegistered";

export type ChannelOutcome =
  | { status: "sent"; providerRef: unknown }
  | { status: "skipped"; reason: string }
  | { status: "failed"; error: string }
  | { status: "already_done" };

export type DeliverResult =
  | { status: "missing" }
  | { status: "delivered"; channels: Partial<Record<NotificationChannel, ChannelOutcome>> };

/** Notificação que ainda não apareceu para o worker (transação de quem chamou aberta). */
export class NotificationNotVisibleError extends Error {
  constructor(id: string) {
    super(`notificação ${id} ainda não visível; tentando de novo`);
    this.name = "NotificationNotVisibleError";
  }
}

type Preferences = Pick<
  NotificationSettingsRow,
  | "pushEnabled"
  | "emailEnabled"
  | "budgetAlertsEnabled"
  | "priceAlertsEnabled"
  | "unusualSpendingAlertsEnabled"
>;
/** Sem linha de preferências, vale o padrão: tudo ligado. */
const DEFAULT_PREFERENCES: Preferences = {
  pushEnabled: true,
  emailEnabled: true,
  budgetAlertsEnabled: true,
  priceAlertsEnabled: true,
  unusualSpendingAlertsEnabled: true,
};

function categoryEnabled(category: NotificationCategory, preferences: Preferences): boolean {
  if (category === "price_alerts") return preferences.priceAlertsEnabled;
  if (category === "budget_alerts") return preferences.budgetAlertsEnabled;
  if (category === "unusual_alerts") return preferences.unusualSpendingAlertsEnabled;
  return true;
}

const ticketError = (ticket: PushTicket) =>
  ticket.status === "error" ? (ticket.details?.error ?? "erro sem código") : null;

/** Resume códigos de erro sem dados do usuário: "DeviceNotRegistered x2, MessageTooBig". */
function summarize(codes: string[]): string {
  const counts = new Map<string, number>();
  for (const code of codes) counts.set(code, (counts.get(code) ?? 0) + 1);
  return [...counts].map(([code, n]) => (n > 1 ? `${code} x${n}` : code)).join(", ");
}

/**
 * Entrega das notificações (worker). Idempotente por canal: cada canal tem uma linha em
 * `notification_deliveries`, e só o que está `pending` é processado. Falha temporária da fonte
 * (rede, 5xx, 429) sobe para o BullMQ tentar de novo; na última tentativa, vira `failed`.
 */
@Injectable()
export class DeliveryService {
  private readonly logger = new Logger(DeliveryService.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly repository: DeliveryRepository,
    private readonly preferences: NotificationsRepository,
    private readonly push: PushClient,
    private readonly email: EmailClient,
    @InjectQueue(QueueName.NOTIFICATIONS)
    private readonly queue: Queue<CheckPushReceiptsJobData>,
  ) {}

  private get db() {
    return this.serviceDb.db;
  }

  async deliver(notificationId: string, isLastAttempt: boolean): Promise<DeliverResult> {
    const notification = await this.repository.findNotification(this.db, notificationId);
    if (!notification) {
      if (isLastAttempt) return { status: "missing" };
      throw new NotificationNotVisibleError(notificationId);
    }
    const type = notification.type as NotificationType;
    const template = NOTIFICATION_TEMPLATES[type];
    const preferences =
      (await this.preferences.findSettings(this.db, notification.userId)) ?? DEFAULT_PREFERENCES;
    const allowed = categoryEnabled(template.category, preferences);

    const channels: Partial<Record<NotificationChannel, ChannelOutcome>> = {};
    for (const channel of template.channels) {
      const delivery = await this.repository.ensureDelivery(this.db, notification, channel);
      if (delivery.status !== "pending") {
        channels[channel] = { status: "already_done" };
        continue;
      }
      let outcome: ChannelOutcome;
      if (!allowed) {
        outcome = { status: "skipped", reason: "category_disabled" };
      } else if (channel === "push" && !preferences.pushEnabled) {
        outcome = { status: "skipped", reason: "push_disabled" };
      } else if (channel === "email" && !preferences.emailEnabled) {
        outcome = { status: "skipped", reason: "email_disabled" };
      } else {
        outcome = await this.attempt(delivery, isLastAttempt, () =>
          channel === "push"
            ? this.sendPush(notification, delivery)
            : this.sendEmail(notification, type),
        );
      }
      await this.record(delivery, outcome);
      channels[channel] = outcome;
    }
    return { status: "delivered", channels };
  }

  /** Recibos do Expo: remove os aparelhos com `DeviceNotRegistered` e anota os outros erros. */
  async checkReceipts(deliveryId: string): Promise<{ checked: number; removedDevices: number }> {
    const delivery = await this.repository.findDelivery(this.db, deliveryId);
    const tickets = (delivery?.providerRef ?? []) as PushTicketRef[];
    if (!delivery || delivery.channel !== "push" || tickets.length === 0) {
      return { checked: 0, removedDevices: 0 };
    }
    const receipts = await this.push.getReceipts(tickets.map((ticket) => ticket.ticketId));
    const unregistered: string[] = [];
    const errors: string[] = [];
    for (const ticket of tickets) {
      const receipt = receipts[ticket.ticketId];
      if (receipt?.status !== "error") continue;
      const code = receipt.details?.error ?? "erro sem código";
      if (code === DEVICE_NOT_REGISTERED) unregistered.push(ticket.deviceId);
      else errors.push(code);
    }
    const removedDevices = await this.repository.deleteDevices(
      this.db,
      delivery.userId,
      unregistered,
    );
    await this.repository.updateDelivery(this.db, delivery.id, {
      receiptsCheckedAt: new Date(),
      ...(errors.length > 0 ? { error: `recibos: ${summarize(errors)}` } : {}),
    });
    return { checked: tickets.length, removedDevices };
  }

  private async attempt(
    delivery: DeliveryRow,
    isLastAttempt: boolean,
    send: () => Promise<ChannelOutcome>,
  ): Promise<ChannelOutcome> {
    try {
      return await send();
    } catch (error) {
      if (!isUpstreamError(error)) throw error;
      const message = `${error.service}: ${error.code ?? error.kind}`;
      if (isRetryableUpstreamError(error) && !isLastAttempt) {
        await this.repository.updateDelivery(this.db, delivery.id, {
          error: message,
          incrementAttempts: true,
        });
        throw error;
      }
      return { status: "failed", error: message };
    }
  }

  private async record(delivery: DeliveryRow, outcome: ChannelOutcome): Promise<void> {
    if (outcome.status === "already_done") return;
    await this.repository.updateDelivery(this.db, delivery.id, {
      incrementAttempts: outcome.status !== "skipped",
      status: outcome.status,
      ...(outcome.status === "sent"
        ? { sentAt: new Date(), error: null, providerRef: outcome.providerRef }
        : {}),
      ...(outcome.status === "skipped" ? { skipReason: outcome.reason } : {}),
      ...(outcome.status === "failed" ? { error: outcome.error } : {}),
    });
  }

  private async sendPush(
    notification: NotificationRow,
    delivery: DeliveryRow,
  ): Promise<ChannelOutcome> {
    const devices = await this.preferences.listDevices(this.db, notification.userId);
    if (devices.length === 0) return { status: "skipped", reason: "no_devices" };

    const tickets = await this.push.send(
      devices.map((device) => ({
        to: device.expoPushToken,
        title: notification.title,
        body: notification.body,
        data: { ...notification.data, notificationId: notification.id, type: notification.type },
        sound: "default" as const,
        priority: "high" as const,
      })),
    );

    const refs: PushTicketRef[] = [];
    const unregistered: string[] = [];
    const errors: string[] = [];
    tickets.forEach((ticket, index) => {
      const device = devices[index]!;
      if (ticket.status === "ok") refs.push({ deviceId: device.id, ticketId: ticket.id });
      else if (ticketError(ticket) === DEVICE_NOT_REGISTERED) unregistered.push(device.id);
      else errors.push(ticketError(ticket)!);
    });
    const removed = await this.repository.deleteDevices(this.db, notification.userId, unregistered);
    if (removed > 0) this.logger.log({ removed }, "aparelhos com token inválido removidos");

    if (refs.length === 0) {
      return {
        status: "failed",
        error: summarize([...unregistered.map(() => DEVICE_NOT_REGISTERED), ...errors]),
      };
    }
    await this.queue.add(
      NotificationJob.CHECK_PUSH_RECEIPTS,
      { deliveryId: delivery.id },
      { delay: RECEIPTS_DELAY_MS, jobId: `receipts-${delivery.id}` },
    );
    return { status: "sent", providerRef: refs };
  }

  private async sendEmail(
    notification: NotificationRow,
    type: NotificationType,
  ): Promise<ChannelOutcome> {
    const rendered = renderNotification(type, notification.data as never).email;
    if (!rendered) return { status: "skipped", reason: "no_email_template" };
    if (!this.email.configured) return { status: "skipped", reason: "email_not_configured" };
    const address = await this.repository.findUserEmail(this.db, notification.userId);
    if (!address) return { status: "skipped", reason: "no_email_address" };

    const { id } = await this.email.send({
      to: address,
      ...rendered,
      idempotencyKey: `notification-${notification.id}-email`,
      tags: [{ name: "type", value: notification.type }],
    });
    return { status: "sent", providerRef: { emailId: id } };
  }
}
