import { Injectable, Logger } from "@nestjs/common";
import { ServiceDatabase } from "@/infra/database";
import type { ApplyCategoryRuleJobData, TransactionsSyncedJobData } from "@/infra/queue";
import { AnomaliesDetector } from "@/modules/anomalies/anomalies-detector";
import { BudgetsDetector } from "@/modules/budgets/budgets-detector";
import { CategoryRuleApplier } from "@/modules/categories/category-rule-applier";
import { SubscriptionsDetector } from "@/modules/subscriptions/subscriptions-detector";
import { TransactionsService } from "@/modules/transactions/transactions.service";

/**
 * O que acontece depois que lançamentos chegam ou mudam de categoria: assinaturas (E07), tetos
 * (E08) e compras fora do padrão (E09), em sequência. Tudo é idempotente: rodar de novo refaz o
 * que faltou sem duplicar. Não depende da fila: o `SpendingProcessor` chama no worker, e os
 * seeders e os testes chamam direto.
 */
@Injectable()
export class SpendingDetectionService {
  private readonly logger = new Logger(SpendingDetectionService.name);

  constructor(
    private readonly serviceDb: ServiceDatabase,
    private readonly transactions: TransactionsService,
    private readonly subscriptions: SubscriptionsDetector,
    private readonly budgets: BudgetsDetector,
    private readonly anomalies: AnomaliesDetector,
    private readonly ruleApplier: CategoryRuleApplier,
  ) {}

  /** Roda os detectores para os lançamentos sincronizados. */
  async detectInSynced(
    data: TransactionsSyncedJobData,
  ): Promise<{ subscriptions: unknown; budgets: unknown; anomalies: unknown }> {
    const { userId, transactionIds, firstSync } = data;
    const subscriptions = await this.serviceDb.db.transaction(async (tx) => {
      const keys = await this.transactions.merchantKeysOf(tx, userId, transactionIds);
      return this.subscriptions.reevaluate(tx, userId, keys);
    });
    const budgets = await this.checkBudgets(userId);
    const anomalies = await this.serviceDb.db.transaction((tx) =>
      this.anomalies.check(tx, userId, transactionIds, firstSync),
    );
    this.logger.log(
      { userId, subscriptions, budgets, anomalies },
      "lançamentos sincronizados processados",
    );
    return { subscriptions, budgets, anomalies };
  }

  /** Confere os tetos do mês e avisa os que passaram de cada faixa. */
  checkBudgets(userId: string): ReturnType<BudgetsDetector["check"]> {
    return this.serviceDb.db.transaction((tx) => this.budgets.check(tx, userId));
  }

  /** Reaplica uma regra de categorização nos últimos 90 dias (E05). */
  async applyCategoryRule({
    userId,
    ruleId,
  }: ApplyCategoryRuleJobData): ReturnType<CategoryRuleApplier["apply"]> {
    const result = await this.serviceDb.db.transaction((tx) =>
      this.ruleApplier.apply(tx, userId, ruleId),
    );
    this.logger.log({ userId, ruleId, ...result }, "regra reaplicada");
    return result;
  }
}
