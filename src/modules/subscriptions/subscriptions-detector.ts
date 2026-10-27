import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import { TransactionsService } from "@/modules/transactions/transactions.service";
import { addDaysToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { detectSubscription, knownServiceName } from "@/shared/subscriptions";
import { SubscriptionsRepository } from "./subscriptions.repository";

/** Histórico olhado na detecção: cabe uma anual. */
const LOOKBACK_DAYS = 400;
/**
 * Categorias que não viram assinatura mesmo sendo mensais (aluguel, impostos, movimentações).
 * PROVISÓRIO.
 */
export const NOT_SUBSCRIPTION_CATEGORIES = new Set([
  "housing",
  "taxes",
  "transfers",
  "investments",
  "salary",
  "other_income",
]);

export interface SubscriptionsDetectionResult {
  merchants: number;
  created: number;
  updated: number;
}

/**
 * Detecção de assinaturas (E07), no worker: reavalia os estabelecimentos afetados por um
 * `transactions-synced`. Só compras em débito. Nunca mexe em manual nem em ignorada (o usuário
 * disse que não é assinatura). Recebe o executor do worker (`ServiceDatabase`).
 */
@Injectable()
export class SubscriptionsDetector {
  constructor(
    private readonly transactions: TransactionsService,
    private readonly repository: SubscriptionsRepository,
  ) {}

  async reevaluate(
    db: DbExecutor,
    userId: string,
    merchantKeys: string[],
    now = new Date(),
  ): Promise<SubscriptionsDetectionResult> {
    const result: SubscriptionsDetectionResult = { merchants: 0, created: 0, updated: 0 };
    if (merchantKeys.length === 0) return result;
    const today = dayKeyInSaoPaulo(now);
    const existing = new Map(
      (await this.repository.byMerchantKeys(db, userId, merchantKeys)).map((row) => [
        row.merchantKey,
        row,
      ]),
    );

    const charges = [];
    let cursor: string | undefined;
    do {
      const page = await this.transactions.list(db, userId, {
        from: addDaysToDayKey(today, -LOOKBACK_DAYS),
        to: today,
        merchantKeys,
        kinds: ["purchase"],
        directions: ["debit"],
        cursor,
        limit: 500,
      });
      charges.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);

    for (const key of merchantKeys) {
      result.merchants += 1;
      const current = existing.get(key);
      if (current && (current.source === "manual" || current.status === "ignored")) continue;
      const mine = charges.filter((charge) => charge.merchantKey === key);
      const last = mine[0];
      if (!last || (last.categoryId && NOT_SUBSCRIPTION_CATEGORIES.has(last.categoryId))) continue;
      const found = detectSubscription(mine, today);
      if (!found) continue;
      const values = {
        merchantKey: key,
        name: knownServiceName(key) ?? last.merchantName ?? key,
        categoryId: last.categoryId,
        accountId: last.accountId,
        period: found.period,
        averageAmountCents: found.averageAmountCents,
        lastAmountCents: found.lastAmountCents,
        lastChargeOn: found.lastChargeOn,
        nextChargeOn: found.nextChargeOn,
        previousAmountCents: found.priceIncrease?.previousAmountCents ?? null,
        priceChangedOn: found.priceIncrease?.changedOn ?? null,
        status: found.stopped ? "stopped" : "active",
        source: "detected",
      };
      if (current) {
        await this.repository.update(db, userId, current.id, values);
        result.updated += 1;
      } else {
        await this.repository.insert(db, userId, values);
        result.created += 1;
      }
    }
    return result;
  }
}
