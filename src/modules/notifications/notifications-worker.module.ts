import { Module } from "@nestjs/common";
import { DeliveryRepository } from "./delivery.repository";
import { DeliveryService } from "./delivery.service";
import { NotificationsProcessor } from "./notifications.processor";
import { NotificationsRepository } from "./notifications.repository";

/** Entrega no worker: push, e-mail e recibos do Expo. Quem dispara aviso usa o `NotifierModule`. */
@Module({
  providers: [NotificationsProcessor, DeliveryService, DeliveryRepository, NotificationsRepository],
})
export class NotificationsWorkerModule {}
