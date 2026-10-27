import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { Database } from "@/infra/database";
import { AccountsService } from "@/modules/accounts/accounts.service";
import { CategoryTreeService } from "@/modules/categories/category-tree.service";
import { budgetStatus, projectedSpend, usedPct } from "@/shared/budgets";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type {
  Budget,
  BudgetListResponse,
  BudgetSummaryResponse,
  CreateBudgetRequest,
  UpdateBudgetRequest,
} from "@/shared/schemas";
import { BudgetSpending } from "./budget-spending";
import { type BudgetRow, BudgetsRepository } from "./budgets.repository";

/**
 * Teto técnico de quem tem tetos ilimitados no plano (o total e um por categoria de cima cabem
 * com folga). PROVISÓRIO.
 */
export const MAX_BUDGETS_PER_USER = 30;

const notFound = () => AppException.notFound("Não encontramos esse teto.");
const invalid = (path: string, message: string) =>
  AppException.validation(message, [{ path, code: "custom", message }]);

/** Violação do único (um teto por categoria, um total), mesmo embrulhada pelo driver. */
function isDuplicate(error: unknown): boolean {
  for (let current = error; current; current = (current as { cause?: unknown }).cause) {
    const pg = current as { code?: string; constraint_name?: string };
    if (pg.code === "23505" && pg.constraint_name === "budgets_user_category_key") return true;
  }
  return false;
}

function toBudget(row: BudgetRow): Budget {
  return {
    id: row.id,
    categoryId: row.categoryId,
    limitCents: row.limitCents,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Tetos de gasto (E08) pela API: CRUD e o resumo do mês (gasto, restante, parte usada,
 * projeção e status). Os avisos são do worker (`BudgetsDetector`).
 */
@Injectable()
export class BudgetsService {
  constructor(
    private readonly database: Database,
    private readonly repository: BudgetsRepository,
    private readonly spending: BudgetSpending,
    private readonly categories: CategoryTreeService,
    private readonly accounts: AccountsService,
    private readonly plans: PlanLimitsService,
  ) {}

  async list(userId: string): Promise<BudgetListResponse> {
    const rows = await this.database.withUser(userId, (tx) => this.repository.list(tx, userId));
    return { data: rows.map(toBudget) };
  }

  async create(userId: string, body: CreateBudgetRequest): Promise<Budget> {
    const { limit } = await this.plans.check(userId, PlanFeature.BUDGETS);
    try {
      const row = await this.database.withUser(userId, async (tx) => {
        if (body.categoryId !== null) {
          const tree = await this.categories.tree(tx);
          if (!tree.nameOf.has(body.categoryId)) {
            throw invalid("categoryId", "Categoria desconhecida.");
          }
          if (tree.parentOf.get(body.categoryId)) {
            throw invalid("categoryId", "O teto é por categoria de cima (soma as subcategorias).");
          }
        }
        const count = (await this.repository.list(tx, userId)).length;
        if (limit !== null && count >= limit) {
          throw AppException.planLimitReached(PlanFeature.BUDGETS, limit);
        }
        if (count >= MAX_BUDGETS_PER_USER) {
          throw AppException.conflict(`Você chegou ao limite de ${MAX_BUDGETS_PER_USER} tetos.`);
        }
        return this.repository.insert(tx, userId, body);
      });
      return toBudget(row);
    } catch (error) {
      if (isDuplicate(error)) {
        throw AppException.conflict(
          body.categoryId ? "Essa categoria já tem teto." : "Você já tem um teto total do mês.",
        );
      }
      throw error;
    }
  }

  async update(userId: string, id: string, body: UpdateBudgetRequest): Promise<Budget> {
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.update(tx, userId, id, body.limitCents),
    );
    if (!row) throw notFound();
    return toBudget(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    const removed = await this.database.withUser(userId, (tx) =>
      this.repository.remove(tx, userId, id),
    );
    if (!removed) throw notFound();
  }

  async summary(
    userId: string,
    month: string | undefined,
    now = new Date(),
  ): Promise<BudgetSummaryResponse> {
    const today = dayKeyInSaoPaulo(now);
    const target = month ?? today.slice(0, 7);
    if (target > today.slice(0, 7)) {
      throw invalid("month", "Esse mês ainda não começou.");
    }
    return this.database.withUser(userId, async (tx) => {
      const budgets = await this.repository.list(tx, userId);
      const hasAccounts = (await this.accounts.balances(tx, userId)) !== null;
      const notices = await this.repository.noticesIn(tx, userId, `${target}-01`);
      const tree = await this.categories.tree(tx);
      const spending = hasAccounts ? await this.spending.ofMonth(tx, userId, target, today) : null;
      return {
        month: target,
        hasAccounts,
        items: budgets.map((budget) => {
          const categoryName = budget.categoryId
            ? (tree.nameOf.get(budget.categoryId) ?? null)
            : null;
          if (!spending) {
            return {
              budget: toBudget(budget),
              categoryName,
              spentCents: null,
              remainingCents: null,
              usedPct: null,
              projectedCents: null,
              status: null,
              noticesSent: notices.get(budget.id) ?? [],
            };
          }
          const spent = budget.categoryId
            ? (spending.byCategory.get(budget.categoryId) ?? 0)
            : spending.total;
          return {
            budget: toBudget(budget),
            categoryName,
            spentCents: spent,
            remainingCents: budget.limitCents - spent,
            usedPct: usedPct(spent, budget.limitCents),
            projectedCents: projectedSpend(spent, target, today),
            status: budgetStatus(spent, budget.limitCents),
            noticesSent: notices.get(budget.id) ?? [],
          };
        }),
      };
    });
  }
}
