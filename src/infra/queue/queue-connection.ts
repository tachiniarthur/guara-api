import { Injectable, Module, type OnApplicationShutdown } from "@nestjs/common";
import Redis from "ioredis";
import { AppConfig } from "@/config";

/**
 * Uma conexão Redis para todas as filas do processo (producers e o canal normal dos workers).
 * Sem ela, cada fila abre a própria: 34 conexões por processo, acima das 50 do Redis gratuito do
 * Render quando duas versões ficam no ar durante o deploy. Cada worker continua abrindo a sua
 * conexão bloqueante (o BullMQ duplica esta). O BullMQ não fecha conexão recebida pronta: o
 * fechamento é aqui.
 */
@Injectable()
export class QueueConnection implements OnApplicationShutdown {
  readonly client: Redis;

  constructor(config: AppConfig) {
    // `maxRetriesPerRequest: null`: exigido pelo BullMQ nas conexões usadas por workers.
    this.client = new Redis(config.get("REDIS_URL"), {
      maxRetriesPerRequest: null,
      connectionName: "guara-api:queue",
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.quit().catch(() => this.client.disconnect());
  }
}

@Module({ providers: [QueueConnection], exports: [QueueConnection] })
export class QueueConnectionModule {}
