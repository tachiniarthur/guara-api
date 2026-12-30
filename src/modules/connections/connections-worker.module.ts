import { Module } from "@nestjs/common";
import { NotificationsWorkerModule } from "@/modules/notifications/notifications-worker.module";
import { ConsentExpiryService } from "./consent-expiry.service";
import { ConnectionsProcessor } from "./connections.processor";
import { ConnectionsRepository } from "./connections.repository";
import { ConnectionsScheduler } from "./connections.scheduler";

/** Conexões no worker: o aviso de consentimento vencendo (E11). */
@Module({
  imports: [NotificationsWorkerModule],
  providers: [
    ConsentExpiryService,
    ConnectionsRepository,
    ConnectionsProcessor,
    ConnectionsScheduler,
  ],
  exports: [ConsentExpiryService],
})
export class ConnectionsWorkerModule {}
