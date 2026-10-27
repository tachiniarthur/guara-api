import { Module } from "@nestjs/common";
import { InboxController } from "./inbox.controller";
import { InboxRepository } from "./inbox.repository";
import { InboxService } from "./inbox.service";
import { NotificationsController } from "./notifications.controller";
import { NotificationsRepository } from "./notifications.repository";
import { NotificationsService } from "./notifications.service";
import { Notifier } from "./notifier.service";

/**
 * Aparelhos (push), preferências de aviso e inbox. `Notifier` é o `notify()` dos outros módulos;
 * o `InboxService` dá a contagem de não lidas para o painel.
 */
@Module({
  controllers: [NotificationsController, InboxController],
  providers: [
    NotificationsService,
    NotificationsRepository,
    InboxService,
    InboxRepository,
    Notifier,
  ],
  exports: [NotificationsService, Notifier, InboxService],
})
export class NotificationsModule {}
