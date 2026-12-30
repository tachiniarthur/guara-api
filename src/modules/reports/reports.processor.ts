import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import type { Job } from "bullmq";
import { type GenerateReportJobData, QueueName, ReportsJob } from "@/infra/queue";
import { type GenerateOutcome, ReportGenerator } from "./report-generator";
import { ReportsPurger } from "./reports-purger";

/** Consumidor da fila `reports`. Registrado só no worker. */
@Processor(QueueName.REPORTS)
export class ReportsProcessor extends WorkerHost {
  private readonly logger = new Logger(ReportsProcessor.name);

  constructor(
    private readonly generator: ReportGenerator,
    private readonly purger: ReportsPurger,
  ) {
    super();
  }

  async process(job: Job): Promise<GenerateOutcome | { expired: number; orphans: number }> {
    switch (job.name) {
      case ReportsJob.GENERATE: {
        const { userId, exportId } = job.data as GenerateReportJobData;
        const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        return this.generator.generate(userId, exportId, { finalAttempt });
      }
      case ReportsJob.PURGE_EXPIRED: {
        const { expired } = await this.purger.purgeExpired();
        const { orphans } = await this.purger.purgeOrphans();
        const result = { expired, orphans };
        this.logger.log({ jobId: job.id, ...result }, "relatórios vencidos apagados");
        return result;
      }
      default:
        throw new Error(`job desconhecido na fila ${QueueName.REPORTS}: ${job.name}`);
    }
  }
}
