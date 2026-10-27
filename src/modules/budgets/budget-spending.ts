import { Injectable } from "@nestjs/common";
import type { DbExecutor } from "@/infra/database";
import { CategoryTreeService } from "@/modules/categories/category-tree.service";
import { TransactionsService } from "@/modules/transactions/transactions.service";
import { lastDayOfMonth } from "@/shared/budgets";

/**
 * Gasto do mês por teto, com a regra de `shared/spending` (a mesma da E06): categoria de cima
 * soma as subcategorias; o teto total soma tudo, sem categoria incluído. Recebe o executor de
 * quem chama (API ou worker).
 */
@Injectable()
export class BudgetSpending {
  constructor(
    private readonly transactions: TransactionsService,
    private readonly categories: CategoryTreeService,
  ) {}

  async ofMonth(
    db: DbExecutor,
    userId: string,
    month: string,
    today: string,
  ): Promise<{ total: number; byCategory: Map<string, number>; nameOf: Map<string, string> }> {
    const last = lastDayOfMonth(month);
    const [sums, tree] = [
      await this.transactions.sumsByCategory(db, userId, {
        from: `${month}-01`,
        to: last < today ? last : today,
      }),
      await this.categories.tree(db),
    ];
    const byCategory = new Map<string, number>();
    let total = 0;
    for (const row of sums) {
      total += row.spentCents;
      if (!row.categoryId) continue;
      const top = tree.parentOf.get(row.categoryId) ?? row.categoryId;
      byCategory.set(top, (byCategory.get(top) ?? 0) + row.spentCents);
    }
    return { total, byCategory, nameOf: tree.nameOf };
  }
}
