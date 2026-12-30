import { Module } from "@nestjs/common";
import { DeliveryRepository } from "./delivery.repository";
import { DeliveryService } from "./delivery.service";
import { InboxRepository } from "./inbox.repository";
import { NotificationsProcessor } from "./notifications.processor";
import { NotificationsRepository } from "./notifications.repository";
import { Notifier } from "./notifier.service";

/**
 * Notificações no worker: entrega por push e e-mail e recibos do Expo. Exporta o `Notifier`
 * para quem dispara aviso a partir de um job (ex.: alertas de preço).
 */
@Module({
  providers: [
    NotificationsProcessor,
    DeliveryService,
    DeliveryRepository,
    NotificationsRepository,
    InboxRepository,
    Notifier,
  ],
  exports: [Notifier],
})
export class NotificationsWorkerModule {}
