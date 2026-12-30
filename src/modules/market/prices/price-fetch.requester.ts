import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { type Queue, QueueEvents } from "bullmq";
import { createHash } from "node:crypto";
import { AppConfig } from "@/config";
import { CacheService } from "@/infra/cache";
import { type FetchPricesJobData, MarketJob, QueueName } from "@/infra/queue";

/** Quanto a API espera o worker buscar antes de responder com o que tiver. */
const FETCH_WAIT_MS = 8_000;
/** Intervalo mínimo entre dois pedidos iguais. */
const ASK_AGAIN_SECONDS = 60;

/**
 * Pede ao worker (fila `market`, job `fetch-prices`) o que faltou no cache e espera o fim do job.
 * O `jobId` junta pedidos iguais em andamento (duas telas abertas não gastam crédito duas vezes);
 * terminado, o mesmo pedido só volta ao worker depois de `ASK_AGAIN_SECONDS`: se a fonte não tinha o
 * dado agora, a próxima tela não espera por ele de novo.
 * Se o worker não responder a tempo, devolve `false` e quem chamou usa o que tiver (sempre lê o
 * cache de novo depois).
 */
@Injectable()
export class PriceFetchRequester implements OnApplicationShutdown {
  private readonly logger = new Logger(PriceFetchRequester.name);
  private events: Promise<QueueEvents> | null = null;

  constructor(
    @InjectQueue(QueueName.MARKET) private readonly queue: Queue<FetchPricesJobData>,
    private readonly config: AppConfig,
    private readonly cache: CacheService,
  ) {}

  async request(data: FetchPricesJobData): Promise<boolean> {
    const digest = createHash("sha1").update(JSON.stringify(data)).digest("hex").slice(0, 16);
    const askedKey = `market:price-fetch:${digest}`;
    if (await this.wasJustAsked(askedKey)) return false;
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
    } finally {
      await this.rememberRequest(askedKey);
    }
  }

  private async wasJustAsked(key: string): Promise<boolean> {
    try {
      return (await this.cache.get<true>(key)) !== null;
    } catch (error) {
      this.logger.warn({ err: error }, "cache fora: o pedido de preços vai ao worker");
      return false;
    }
  }

  private async rememberRequest(key: string): Promise<void> {
    try {
      await this.cache.set(key, true, ASK_AGAIN_SECONDS);
    } catch (error) {
      this.logger.warn({ err: error }, "pedido de preços não anotado; o próximo pode repetir");
    }
  }

  /** Conexão de eventos da fila (bloqueante, própria), aberta só no primeiro pedido. */
  private queueEvents(): Promise<QueueEvents> {
    this.events ??= this.connectEvents().catch((error: unknown) => {
      // A conexão que falhou não fica guardada: o próximo pedido tenta de novo.
      this.events = null;
      throw error;
    });
    return this.events;
  }

  private async connectEvents(): Promise<QueueEvents> {
    const events = new QueueEvents(QueueName.MARKET, {
      connection: {
        url: this.config.get("REDIS_URL"),
        connectionName: "guara-api:market-events",
      },
      prefix: "guara",
    });
    try {
      await events.waitUntilReady();
      return events;
    } catch (error) {
      await events.close();
      throw error;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await (await this.events)?.close();
  }
}
