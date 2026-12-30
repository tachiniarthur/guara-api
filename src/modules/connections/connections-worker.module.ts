import { Module } from "@nestjs/common";
import { NotifierModule } from "@/modules/notifications/notifier.module";
import { ConsentExpiryService } from "./consent-expiry.service";
import { ConnectionsProcessor } from "./connections.processor";
import { ConnectionsRepository } from "./connections.repository";
import { ConnectionsScheduler } from "./connections.scheduler";

/** Conexões no worker: o aviso de consentimento vencendo (E11). */
@Module({
  imports: [NotifierModule],
  providers: [
    ConsentExpiryService,
    ConnectionsRepository,
    ConnectionsProcessor,
    ConnectionsScheduler,
  ],
  exports: [ConsentExpiryService],
})
export class ConnectionsWorkerModule {}
