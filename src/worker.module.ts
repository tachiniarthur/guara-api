import { Module } from "@nestjs/common";
import { ConfigModule } from "@/config";
import { CacheModule } from "@/infra/cache";
import { CryptoModule } from "@/infra/crypto";
import { ServiceDatabaseModule } from "@/infra/database";
import { LoggerModule } from "@/infra/logger";
import { QueueModule, SystemProcessor } from "@/infra/queue";
import { IntegrationsModule } from "@/integrations";
import { AccountDeletionWorkerModule } from "@/modules/account-deletion/account-deletion-worker.module";
import { BelongingsWorkerModule } from "@/modules/belongings/belongings-worker.module";
import { ConnectionsWorkerModule } from "@/modules/connections/connections-worker.module";
import { InvestmentsWorkerModule } from "@/modules/investments/investments-worker.module";
import { MarketWorkerModule } from "@/modules/market/market-worker.module";
import { SpendingWorkerModule } from "@/modules/spending/spending-worker.module";
import { PriceAlertsWorkerModule } from "@/modules/price-alerts/price-alerts-worker.module";
import { ReportsWorkerModule } from "@/modules/reports/reports-worker.module";
import { NotificationsWorkerModule } from "@/modules/notifications/notifications-worker.module";

/**
 * Módulo raiz do worker. Importa a infraestrutura e os módulos que têm processors.
 * Processors (`*.processor.ts`) são registrados só aqui, nunca no AppModule.
 */
@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    ServiceDatabaseModule,
    CacheModule,
    QueueModule,
    CryptoModule,
    IntegrationsModule,
    MarketWorkerModule,
    NotificationsWorkerModule,
    InvestmentsWorkerModule,
    PriceAlertsWorkerModule,
    SpendingWorkerModule,
    ReportsWorkerModule,
    ConnectionsWorkerModule,
    BelongingsWorkerModule,
    AccountDeletionWorkerModule,
  ],
  providers: [SystemProcessor],
})
export class WorkerModule {}
