import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import type { Job } from "bullmq";
import { ServiceDatabase } from "@/infra/database";
import {
  type ApplyCategoryRuleJobData,
  QueueName,
  SpendingJob,
  type TransactionsSyncedJobData,
} from "@/infra/queue";
import { AnomaliesDetector } from "@/modules/anomalies/anomalies-detector";
import { CategoryRuleApplier } from "@/modules/categories/category-rule-applier";
import { BudgetsDetector } from "@/modules/budgets/budgets-detector";
import { SubscriptionsDetector } from "@/modules/subscriptions/subscriptions-detector";
import { TransactionsService } from "@/modules/transactions/transactions.service";

/**
 * Consumidor único da fila `spending` (um job só chega a um processor da fila; por isso os
 * detectores de gastos rodam todos aqui, em sequência). Para `transactions-synced`: assinaturas
 * (E07), tetos (E08) e compras fora do padrão (E09). Todos são idempotentes:
 * uma nova tentativa do job refaz o que faltou sem duplicar. Registrado só no worker.
 */
@Processor(QueueName.SPENDING)
export class SpendingProcessor extends WorkerHost {
  private readonly logger = new Logger(SpendingProcessor.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly transactions: TransactionsService,
    private readonly subscriptions: SubscriptionsDetector,
    private readonly budgets: BudgetsDetector,
    private readonly anomalies: AnomaliesDetector,
    private readonly ruleApplier: CategoryRuleApplier,
  ) {
    super();
  }

  async process(job: Job): Promise<unknown> {
    switch (job.name) {
      case SpendingJob.TRANSACTIONS_SYNCED:
        return this.transactionsSynced(job.data as TransactionsSyncedJobData);
      case SpendingJob.APPLY_CATEGORY_RULE:
        return this.applyCategoryRule(job.data as ApplyCategoryRuleJobData);
      default:
        throw new Error(`job desconhecido na fila ${QueueName.SPENDING}: ${job.name}`);
    }
  }

  /** Roda os detectores para os lançamentos do job. */
  async transactionsSynced(
    data: TransactionsSyncedJobData,
  ): Promise<{ subscriptions: unknown; budgets: unknown; anomalies: unknown }> {
    const { userId, transactionIds, firstSync } = data;
    const subscriptions = await this.serviceDb.db.transaction(async (tx) => {
      const keys = await this.transactions.merchantKeysOf(tx, userId, transactionIds);
      return this.subscriptions.reevaluate(tx, userId, keys);
    });
    const budgets = await this.serviceDb.db.transaction((tx) => this.budgets.check(tx, userId));
    const anomalies = await this.serviceDb.db.transaction((tx) =>
      this.anomalies.check(tx, userId, transactionIds, firstSync),
    );
    this.logger.log(
      { userId, subscriptions, budgets, anomalies },
      "lançamentos sincronizados processados",
    );
    return { subscriptions, budgets, anomalies };
  }

  /** Reaplica uma regra de categorização nos últimos 90 dias (E05). */
  async applyCategoryRule(data: ApplyCategoryRuleJobData) {
    const result = await this.serviceDb.db.transaction((tx) =>
      this.ruleApplier.apply(tx, data.userId, data.ruleId),
    );
    this.logger.log({ userId: data.userId, ruleId: data.ruleId, ...result }, "regra reaplicada");
    return result;
  }
}
