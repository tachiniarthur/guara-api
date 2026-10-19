import { Module } from "@nestjs/common";
import { ConfigModule } from "@/config";
import { CacheModule } from "@/infra/cache";
import { CryptoModule } from "@/infra/crypto";
import { ServiceDatabaseModule } from "@/infra/database";
import { LoggerModule } from "@/infra/logger";
import { QueueModule, SystemProcessor } from "@/infra/queue";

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
  ],
  providers: [SystemProcessor],
})
export class WorkerModule {}
