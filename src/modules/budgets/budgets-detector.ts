import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import { Notifier } from "@/modules/notifications/notifier.service";
import { bandsReached } from "@/shared/budgets";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { BudgetSpending } from "./budget-spending";
import { BudgetsRepository } from "./budgets.repository";

export interface BudgetsCheckResult {
  budgets: number;
  notices: number;
}

/**
 * Avisos de teto (E08), no worker: depois de um `transactions-synced`, confere os tetos do mês
 * atual e avisa cada faixa (80% e 100%) uma vez por teto e mês. O aviso é reservado em
 * `budget_notices` (`on conflict do nothing`) antes do `notify()`, na mesma transação: rodar de
 * novo não repete, e recategorizar depois não "desenvia". A preferência `budget_alerts_enabled`
 * é respeitada na entrega (o aviso fica na inbox, sem push nem e-mail).
 */
@Injectable()
export class BudgetsDetector {
  constructor(
    private readonly repository: BudgetsRepository,
    private readonly spending: BudgetSpending,
    private readonly notifier: Notifier,
  ) {}

  async check(db: DbExecutor, userId: string, now = new Date()): Promise<BudgetsCheckResult> {
    const budgets = await this.repository.list(db, userId);
    const result: BudgetsCheckResult = { budgets: budgets.length, notices: 0 };
    if (budgets.length === 0) return result;
    const today = dayKeyInSaoPaulo(now);
    const month = today.slice(0, 7);
    const monthStart = `${month}-01`;
    const { total, byCategory, nameOf } = await this.spending.ofMonth(db, userId, month, today);

    for (const budget of budgets) {
      const spent = budget.categoryId ? (byCategory.get(budget.categoryId) ?? 0) : total;
      for (const band of bandsReached(spent, budget.limitCents)) {
        const noticeId = await this.repository.claimNotice(db, userId, budget.id, monthStart, band);
        if (!noticeId) continue;
        const { id } = await this.notifier.notify(db, userId, {
          type: band >= 100 ? "budget_exceeded" : "budget_threshold_reached",
          data: {
            budgetId: budget.id,
            categoryId: budget.categoryId,
            categoryName: budget.categoryId ? (nameOf.get(budget.categoryId) ?? null) : null,
            month,
            band,
            spentCents: spent,
            limitCents: budget.limitCents,
          },
          dedupeKey: `budget:${budget.id}:${month}:${band}`,
        });
        await this.repository.linkNotification(db, userId, noticeId, id);
        result.notices += 1;
      }
    }
    return result;
  }
}
