import { Module } from "@nestjs/common";
import { ConfigModule } from "@/config";
import { LoggerModule } from "@/infra/logger";

/**
 * Módulo raiz do worker. Importa a infraestrutura e os módulos que têm processors.
 * Processors (`*.processor.ts`) são registrados só aqui, nunca no AppModule.
 */
@Module({
  imports: [ConfigModule, LoggerModule],
})
export class WorkerModule {}
