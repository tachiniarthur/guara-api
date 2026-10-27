import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import { CategoryTreeService } from "@/modules/categories/category-tree.service";
import { Notifier } from "@/modules/notifications/notifier.service";
import {
  type TransactionItem,
  TransactionsService,
} from "@/modules/transactions/transactions.service";
import { type PurchaseForAnomaly, unusualReasons } from "@/shared/anomalies";
import { addDaysToDayKey } from "@/shared/dates";
import { AnomaliesRepository } from "./anomalies.repository";

export interface AnomaliesCheckResult {
  checked: number;
  flagged: number;
}

const HISTORY_DAYS = 180;

const toPurchase = (item: TransactionItem): PurchaseForAnomaly => ({
  id: item.id,
  occurredOn: item.occurredOn,
  occurredAt: item.occurredAt ? new Date(item.occurredAt) : null,
  amountCents: item.amountCents,
  categoryId: item.categoryId,
  merchantKey: item.merchantKey,
});

/**
 * Compras fora do padrão (E09), no worker: confere as compras em débito de um
 * `transactions-synced`, ignorando o primeiro sync (histórico, para não alarmar). Cada compra é
 * marcada uma vez (`on conflict do nothing`) e só então avisada, na mesma transação. A
 * preferência `unusual_spending_alerts_enabled` vale na entrega.
 */
@Injectable()
export class AnomaliesDetector {
  constructor(
    private readonly transactions: TransactionsService,
    private readonly repository: AnomaliesRepository,
    private readonly categories: CategoryTreeService,
    private readonly notifier: Notifier,
  ) {}

  async check(
    db: DbExecutor,
    userId: string,
    transactionIds: string[],
    firstSync: boolean,
  ): Promise<AnomaliesCheckResult> {
    if (firstSync || transactionIds.length === 0) return { checked: 0, flagged: 0 };
    const candidates = (await this.transactions.byIds(db, userId, transactionIds)).filter(
      (item) => item.direction === "debit" && item.kind === "purchase",
    );
    const result: AnomaliesCheckResult = { checked: candidates.length, flagged: 0 };
    if (candidates.length === 0) return result;

    const days = candidates.map((item) => item.occurredOn).sort();
    const history: TransactionItem[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.transactions.list(db, userId, {
        from: addDaysToDayKey(days[0]!, -HISTORY_DAYS),
        to: days[days.length - 1],
        kinds: ["purchase"],
        directions: ["debit"],
        cursor,
        limit: 500,
      });
      history.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    const first = await this.transactions.firstTransactionOn(db, userId);
    const tree = await this.categories.tree(db);
    const topOf = (id: string) => tree.parentOf.get(id) ?? id;
    const purchases = history.map(toPurchase);

    for (const candidate of candidates) {
      const reasons = unusualReasons(toPurchase(candidate), purchases, first, topOf);
      if (reasons.length === 0) continue;
      const id = await this.repository.claim(db, userId, candidate.id, reasons, {
        amountCents: candidate.amountCents,
      });
      if (!id) continue;
      const top = candidate.categoryId ? topOf(candidate.categoryId) : null;
      const notification = await this.notifier.notify(db, userId, {
        type: "unusual_transaction",
        data: {
          transactionId: candidate.id,
          reasons,
          amountCents: candidate.amountCents,
          merchantName: candidate.merchantName,
          categoryName: top ? (tree.nameOf.get(top) ?? null) : null,
          occurredOn: candidate.occurredOn,
        },
        dedupeKey: `unusual:${candidate.id}`,
      });
      await this.repository.linkNotification(db, userId, id, notification.id);
      result.flagged += 1;
    }
    return result;
  }
}
