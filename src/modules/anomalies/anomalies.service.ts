import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanLimitsService } from "@/common/plans";
import { Database } from "@/infra/database";
import {
  type TransactionItem,
  TransactionsService,
} from "@/modules/transactions/transactions.service";
import {
  type Anomaly,
  type AnomalyListQuery,
  type AnomalyListResponse,
  NOT_RECOGNIZED_GUIDANCE,
  type UpdateAnomalyRequest,
} from "@/shared/schemas";
import { AnomaliesRepository, type UnusualTransactionRow } from "./anomalies.repository";

/** Teto da lista: bem acima do que se marca em meses de uso. PROVISÓRIO. */
const MAX_LISTED = 200;

function toAnomaly(row: UnusualTransactionRow, tx: TransactionItem): Anomaly {
  return {
    id: row.id,
    reasons: row.reasons as Anomaly["reasons"],
    status: row.status as Anomaly["status"],
    details: row.details,
    transaction: {
      id: tx.id,
      accountId: tx.accountId,
      occurredOn: tx.occurredOn,
      occurredAt: tx.occurredAt,
      amountCents: tx.amountCents,
      description: tx.description,
      merchantName: tx.merchantName,
      categoryId: tx.categoryId,
    },
    guidance: row.status === "not_recognized" ? NOT_RECOGNIZED_GUIDANCE : null,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Compras fora do padrão (E09) pela API: lista e a resposta "reconheço" / "não reconheço". */
@Injectable()
export class AnomaliesService {
  constructor(
    private readonly database: Database,
    private readonly repository: AnomaliesRepository,
    private readonly transactions: TransactionsService,
    private readonly plans: PlanLimitsService,
  ) {}

  /** As marcadas mais recentes, só das compras que o histórico do plano mostra. */
  async list(
    userId: string,
    query: AnomalyListQuery,
    now = new Date(),
  ): Promise<AnomalyListResponse> {
    const historyStart = await this.plans.historyStart(userId, now);
    return this.database.withUser(userId, async (tx) => {
      const rows = await this.repository.list(tx, userId, {
        status: query.status,
        limit: MAX_LISTED,
      });
      const ids = rows.map((row) => row.transactionId);
      const items = new Map(
        (await this.transactions.byIds(tx, userId, ids)).map((item) => [item.id, item]),
      );
      return {
        data: rows.flatMap((row) => {
          const item = items.get(row.transactionId);
          const isVisible = item && (historyStart === null || item.occurredOn >= historyStart);
          return isVisible ? [toAnomaly(row, item)] : [];
        }),
      };
    });
  }

  async update(userId: string, id: string, body: UpdateAnomalyRequest): Promise<Anomaly> {
    return this.database.withUser(userId, async (tx) => {
      const row = await this.repository.resolve(tx, userId, id, body.status);
      if (!row) throw AppException.notFound("Não encontramos essa compra.");
      const [item] = await this.transactions.byIds(tx, userId, [row.transactionId]);
      if (!item) throw AppException.notFound("Não encontramos essa compra.");
      return toAnomaly(row, item);
    });
  }
}
