import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import {
  type TransactionItem,
  TransactionsService,
} from "@/modules/transactions/transactions.service";
import { type CategoryRuleForMatch, ruleMatches } from "@/shared/categories";
import { addDaysToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { CategoryRulesRepository } from "./category-rules.repository";

/** Janela de "reaplicar nos lançamentos antigos". PROVISÓRIO. */
export const APPLY_RULE_DAYS = 90;

export interface ApplyRuleResult {
  matched: number;
  /** Mudaram de categoria (escolha à mão nunca muda). */
  updated: number;
}

/**
 * Reaplica uma regra do usuário nos lançamentos dos últimos 90 dias (job
 * `apply-category-rule`, no worker). Usa o `setCategory` do C1 com origem `rule`: categoria
 * escolhida à mão nunca é sobrescrita.
 */
@Injectable()
export class CategoryRuleApplier {
  constructor(
    private readonly rules: CategoryRulesRepository,
    private readonly transactions: TransactionsService,
  ) {}

  async apply(
    db: DbExecutor,
    userId: string,
    ruleId: string,
    now = new Date(),
  ): Promise<ApplyRuleResult> {
    const row = await this.rules.find(db, userId, ruleId);
    // Regra apagada depois de pedir: nada a fazer.
    if (!row) return { matched: 0, updated: 0 };
    const rule: CategoryRuleForMatch = {
      id: row.id,
      categoryId: row.categoryId,
      matchType: row.matchType as CategoryRuleForMatch["matchType"],
      pattern: row.pattern,
      accountId: row.accountId,
      minAmountCents: row.minAmountCents,
      maxAmountCents: row.maxAmountCents,
    };
    const today = dayKeyInSaoPaulo(now);
    const items: TransactionItem[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.transactions.list(db, userId, {
        from: addDaysToDayKey(today, -APPLY_RULE_DAYS),
        to: today,
        cursor,
        limit: 500,
      });
      items.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    const ids = items.filter((item) => ruleMatches(rule, item)).map((item) => item.id);
    const updated = await this.transactions.setCategory(db, userId, ids, rule.categoryId, "rule");
    return { matched: ids.length, updated };
  }
}
