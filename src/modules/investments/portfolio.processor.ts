import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import type { Job } from "bullmq";
import { PortfolioJob, QueueName } from "@/infra/queue";
import { PortfolioSnapshotService, type SnapshotRunResult } from "./portfolio-snapshot.service";

/** Consumidor da fila `portfolio`. Registrado só no worker. */
@Processor(QueueName.PORTFOLIO)
export class PortfolioProcessor extends WorkerHost {
  private readonly logger = new Logger(PortfolioProcessor.name);

  constructor(private readonly snapshots: PortfolioSnapshotService) {
    super();
  }

  async process(job: Job): Promise<SnapshotRunResult> {
    switch (job.name) {
      case PortfolioJob.SNAPSHOT: {
        const result = await this.snapshots.snapshotAll();
        this.logger.log({ jobId: job.id, ...result }, "fotos diárias da carteira gravadas");
        // Falhar o job faz a fila tentar de novo; quem já tem a foto do dia não é refeito.
        if (result.failed > 0) {
          throw new Error(`${result.failed} de ${result.users} fotos diárias falharam`);
        }
        return result;
      }
      default:
        throw new Error(`job desconhecido na fila ${QueueName.PORTFOLIO}: ${job.name}`);
    }
  }
}
