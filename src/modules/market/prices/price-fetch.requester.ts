import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { type Queue, QueueEvents } from "bullmq";
import { createHash } from "node:crypto";
import { AppConfig } from "@/config";
import { type FetchPricesJobData, MarketJob, QueueName } from "@/infra/queue";

/** Quanto a API espera o worker buscar antes de responder com o que tiver. */
export const FETCH_WAIT_MS = 8_000;

/**
 * Pede ao worker (fila `market`, job `fetch-prices`) o que faltou no cache e espera o fim do job.
 * O `jobId` junta pedidos iguais em andamento (duas telas abertas não gastam crédito duas vezes);
 * o job some ao terminar, então o próximo pedido busca de novo se o cache ainda não tiver o dado.
 * Se o worker não responder a tempo, devolve `false` e quem chamou usa o que tiver (sempre lê o
 * cache de novo depois).
 */
@Injectable()
export class PriceFetchRequester implements OnApplicationShutdown {
  private readonly logger = new Logger(PriceFetchRequester.name);
  private events: QueueEvents | null = null;

  constructor(
    @InjectQueue(QueueName.MARKET) private readonly queue: Queue<FetchPricesJobData>,
    private readonly config: AppConfig,
  ) {}

  async request(data: FetchPricesJobData): Promise<boolean> {
    const digest = createHash("sha1").update(JSON.stringify(data)).digest("hex").slice(0, 16);
    try {
      const job = await this.queue.add(MarketJob.FETCH_PRICES, data, {
        jobId: `${MarketJob.FETCH_PRICES}-${digest}`,
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: true,
      });
      await job.waitUntilFinished(await this.queueEvents(), FETCH_WAIT_MS);
      return true;
    } catch (error) {
      this.logger.warn({ err: error }, "busca de preços no worker não terminou a tempo");
      return false;
    }
  }

  /** Conexão de eventos da fila (bloqueante, própria), aberta só no primeiro pedido. */
  private async queueEvents(): Promise<QueueEvents> {
    if (!this.events) {
      this.events = new QueueEvents(QueueName.MARKET, {
        connection: {
          url: this.config.get("REDIS_URL"),
          connectionName: "guara-api:market-events",
        },
        prefix: "guara",
      });
      await this.events.waitUntilReady();
    }
    return this.events;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.events?.close();
  }
}
