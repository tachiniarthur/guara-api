import { Module } from "@nestjs/common";
import { InboxController } from "./inbox.controller";
import { InboxRepository } from "./inbox.repository";
import { InboxService } from "./inbox.service";
import { NotificationsController } from "./notifications.controller";
import { NotificationsRepository } from "./notifications.repository";
import { NotificationsService } from "./notifications.service";
import { NotifierModule } from "./notifier.module";

/**
 * Aparelhos (push), preferências de aviso e inbox. O `NotifierModule` dá o `notify()` aos outros
 * módulos; o `InboxService` dá a contagem de não lidas para o painel.
 */
@Module({
  imports: [NotifierModule],
  controllers: [NotificationsController, InboxController],
  providers: [NotificationsService, NotificationsRepository, InboxService, InboxRepository],
  exports: [NotificationsService, NotifierModule, InboxService],
})
export class NotificationsModule {}
