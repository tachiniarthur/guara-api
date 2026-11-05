import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import type { Queue } from "bullmq";
import { QueueName } from "@/infra/queue";

/**
 * Agendamento que existia até 05/11/2026: atualizava todo mês o valor dos veículos pela tabela
 * FIPE. O Guará não usa mais a FIPE (o valor é sempre o que a pessoa informa), mas o agendamento
 * fica gravado no Redis: sem esta limpeza ele continuaria criando jobs que ninguém processa.
 */
export const RETIRED_FIPE_SCHEDULER = "refresh-fipe-values";

/**
 * Na subida do worker, apaga o agendamento antigo da FIPE e os jobs que ele deixou na fila
 * `belongings`. Idempotente: sem nada para apagar, não faz nada. Pode sair quando todos os
 * ambientes já tiverem subido com esta versão.
 */
@Injectable()
export class BelongingsScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(BelongingsScheduler.name);

  constructor(@InjectQueue(QueueName.BELONGINGS) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    const removed = await this.queue.removeJobScheduler(RETIRED_FIPE_SCHEDULER);
    if (!removed) return;
    await this.queue.drain(true);
    this.logger.log("agendamento antigo da tabela FIPE removido");
  }
}
