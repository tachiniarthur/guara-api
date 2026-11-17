import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database } from "@/infra/database";
import { CategoriesService } from "@/modules/categories/categories.service";
import { SubscriptionsService } from "@/modules/subscriptions/subscriptions.service";
import {
  type TransactionItem,
  TransactionsService,
} from "@/modules/transactions/transactions.service";
import { dayKeyInSaoPaulo, monthKeyInSaoPaulo } from "@/shared/dates";
import {
  NOT_RECURRING_CATEGORIES,
  RECURRING_LOOKBACK_MONTHS,
  addMonthsToMonthKey,
  detectRecurringExpense,
  firstDayOf,
  monthOfDay,
  projectFixedExpenses,
} from "@/shared/planned-expenses";
import type {
  CreatePlannedExpenseRequest,
  PlannedExpense,
  PlannedExpenseListResponse,
  PlannedExpenseSuggestion,
  PlannedExpenseSuggestionListResponse,
  SpendingProjectionQuery,
  SpendingProjectionResponse,
  UpdatePlannedExpenseRequest,
} from "@/shared/schemas";
import { SPENDING_DEBIT_KINDS } from "@/shared/spending";
import { knownServiceName } from "@/shared/subscriptions";
import {
  type NewPlannedExpense,
  type PlannedExpenseRow,
  PlannedExpensesRepository,
} from "./planned-expenses.repository";

const invalid = (path: string, message: string) =>
  AppException.validation(message, [{ path, code: "custom", message }]);
const notFound = () => AppException.notFound("Não encontramos esse gasto futuro.");

export function toPlannedExpense(row: PlannedExpenseRow): PlannedExpense {
  return {
    id: row.id,
    name: row.name,
    amountCents: row.amountCents,
    categoryId: row.categoryId,
    startMonth: monthOfDay(row.startMonth),
    endMonth: row.endMonth ? monthOfDay(row.endMonth) : null,
    source: row.source as PlannedExpense["source"],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Nome da sugestão: o do estabelecimento, o de um serviço conhecido ou o texto do extrato. */
function suggestionName(last: TransactionItem, key: string): string {
  const name = last.merchantName?.trim() || knownServiceName(key) || last.description.trim();
  return (name || key).slice(0, 80);
}

/**
 * Gastos futuros: cadastro (parcela do carro até 2031), sugestões de gasto recorrente vindas dos
 * lançamentos e a projeção dos gastos fixos dos próximos meses (assinaturas ativas + gastos
 * futuros). O mês atual nunca é projetado: ele mostra o que já foi gasto.
 */
@Injectable()
export class PlannedExpensesService {
  constructor(
    private readonly database: Database,
    private readonly repository: PlannedExpensesRepository,
    private readonly transactions: TransactionsService,
    private readonly subscriptions: SubscriptionsService,
    private readonly categories: CategoriesService,
  ) {}

  async list(userId: string): Promise<PlannedExpenseListResponse> {
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.listActive(tx, userId),
    );
    return { data: rows.map(toPlannedExpense) };
  }

  async create(
    userId: string,
    body: CreatePlannedExpenseRequest,
    now = new Date(),
  ): Promise<PlannedExpense> {
    if (body.categoryId) await this.assertCategory(userId, body.categoryId);
    const current = monthKeyInSaoPaulo(now);
    const startMonth = body.startMonth ?? addMonthsToMonthKey(current, 1);
    const endMonth = body.endMonth ?? null;
    this.assertMonths(startMonth, endMonth, current);
    const values: NewPlannedExpense = {
      name: body.name,
      amountCents: body.amountCents,
      categoryId: body.categoryId ?? null,
      startMonth: firstDayOf(startMonth),
      endMonth: endMonth ? firstDayOf(endMonth) : null,
      source: body.merchantKey ? "detected" : "manual",
      merchantKey: body.merchantKey ?? null,
      status: "active",
    };
    const row = await this.database.withUser(userId, async (tx) => {
      if (!body.merchantKey) return this.repository.insert(tx, userId, values);
      const existing = await this.repository.byMerchantKey(tx, userId, body.merchantKey);
      if (!existing) return this.repository.insert(tx, userId, values);
      if (existing.status === "active") {
        throw AppException.conflict("Esse gasto já está nos seus gastos futuros.");
      }
      // Recusado antes e aceito agora: a mesma linha volta a valer.
      return (await this.repository.update(tx, userId, existing.id, values))!;
    });
    return toPlannedExpense(row);
  }

  async update(
    userId: string,
    id: string,
    body: UpdatePlannedExpenseRequest,
    now = new Date(),
  ): Promise<PlannedExpense> {
    if (body.categoryId) await this.assertCategory(userId, body.categoryId);
    const row = await this.database.withUser(userId, async (tx) => {
      const current = await this.repository.find(tx, userId, id);
      if (!current) return null;
      const startMonth = body.startMonth ?? monthOfDay(current.startMonth);
      const endMonth =
        body.endMonth !== undefined
          ? body.endMonth
          : current.endMonth
            ? monthOfDay(current.endMonth)
            : null;
      if (body.startMonth !== undefined || body.endMonth !== undefined) {
        this.assertMonths(startMonth, endMonth, monthKeyInSaoPaulo(now));
      }
      const patch: Partial<NewPlannedExpense> = {};
      if (body.name !== undefined) patch.name = body.name;
      if (body.amountCents !== undefined) patch.amountCents = body.amountCents;
      if (body.categoryId !== undefined) patch.categoryId = body.categoryId;
      if (body.startMonth !== undefined) patch.startMonth = firstDayOf(body.startMonth);
      if (body.endMonth !== undefined) {
        patch.endMonth = body.endMonth ? firstDayOf(body.endMonth) : null;
      }
      return this.repository.update(tx, userId, id, patch);
    });
    if (!row) throw notFound();
    return toPlannedExpense(row);
  }

  /** Apaga. O que veio de uma sugestão fica como recusado, para a sugestão não voltar. */
  async remove(userId: string, id: string): Promise<void> {
    await this.database.withUser(userId, async (tx) => {
      const current = await this.repository.find(tx, userId, id);
      if (!current) throw notFound();
      if (current.source === "detected") {
        await this.repository.update(tx, userId, id, { status: "dismissed" });
      } else {
        await this.repository.remove(tx, userId, id);
      }
    });
  }

  /**
   * Gastos que se repetiram nos últimos 12 meses (3 meses seguidos ou mais, valor parecido) e
   * ainda não são assinatura nem gasto futuro (aceito ou recusado). Maior valor primeiro.
   */
  async suggestions(
    userId: string,
    now = new Date(),
  ): Promise<PlannedExpenseSuggestionListResponse> {
    const current = monthKeyInSaoPaulo(now);
    const [charges, known] = await this.database.withUser(userId, async (tx) => {
      const found: TransactionItem[] = [];
      let cursor: string | undefined;
      do {
        const page = await this.transactions.list(tx, userId, {
          from: firstDayOf(addMonthsToMonthKey(current, -RECURRING_LOOKBACK_MONTHS)),
          to: dayKeyInSaoPaulo(now),
          kinds: [...SPENDING_DEBIT_KINDS],
          directions: ["debit"],
          cursor,
          limit: 500,
        });
        found.push(...page.data);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return [found, await this.repository.merchantKeys(tx, userId)] as const;
    });
    const skip = new Set([...known, ...(await this.subscriptions.merchantKeys(userId))]);

    const byMerchant = new Map<string, TransactionItem[]>();
    for (const charge of charges) {
      if (!charge.merchantKey || skip.has(charge.merchantKey)) continue;
      byMerchant.set(charge.merchantKey, [...(byMerchant.get(charge.merchantKey) ?? []), charge]);
    }

    const data: PlannedExpenseSuggestion[] = [];
    for (const [key, items] of byMerchant) {
      // Lista do mais recente ao mais antigo: o primeiro é o último lançamento.
      const last = items[0]!;
      if (last.categoryId && NOT_RECURRING_CATEGORIES.has(last.categoryId)) continue;
      const found = detectRecurringExpense(items, current);
      if (!found) continue;
      data.push({
        key,
        name: suggestionName(last, key),
        amountCents: found.amountCents,
        categoryId: last.categoryId,
        months: found.months,
        lastChargeOn: found.lastChargeOn,
      });
    }
    data.sort((a, b) => b.amountCents - a.amountCents || a.name.localeCompare(b.name, "pt-BR"));
    return { data };
  }

  /** "Não é um gasto fixo": a sugestão não volta. */
  async dismiss(userId: string, merchantKey: string, now = new Date()): Promise<void> {
    const suggestion = (await this.suggestions(userId, now)).data.find(
      (item) => item.key === merchantKey,
    );
    if (!suggestion) throw AppException.notFound("Não encontramos essa sugestão.");
    await this.database.withUser(userId, (tx) =>
      this.repository.insert(tx, userId, {
        name: suggestion.name,
        amountCents: suggestion.amountCents,
        categoryId: suggestion.categoryId,
        startMonth: firstDayOf(addMonthsToMonthKey(monthKeyInSaoPaulo(now), 1)),
        endMonth: null,
        source: "detected",
        merchantKey,
        status: "dismissed",
      }),
    );
  }

  /** Gastos fixos previstos dos meses depois do atual: assinaturas ativas + gastos futuros. */
  async projection(
    userId: string,
    query: SpendingProjectionQuery,
    now = new Date(),
  ): Promise<SpendingProjectionResponse> {
    const currentMonth = monthKeyInSaoPaulo(now);
    const [subscriptions, planned] = await Promise.all([
      this.subscriptions.list(userId, { status: "active" }, now),
      this.list(userId),
    ]);
    return {
      currentMonth,
      months: projectFixedExpenses({
        currentMonth,
        count: query.months,
        subscriptions: subscriptions.data.map((item) => ({
          id: item.id,
          name: item.name,
          categoryId: item.categoryId,
          period: item.period,
          amountCents: item.amountCents,
          nextChargeOn: item.nextChargeOn,
        })),
        planned: planned.data,
      }),
    };
  }

  /** Fim depois do início e ainda por vir (um gasto que já acabou nunca entraria na projeção). */
  private assertMonths(startMonth: string, endMonth: string | null, currentMonth: string) {
    if (endMonth === null) return;
    if (endMonth < startMonth) throw invalid("endMonth", "O fim não pode ser antes do início.");
    if (endMonth <= currentMonth) {
      throw invalid("endMonth", "O último mês precisa ser depois do mês atual.");
    }
  }

  private async assertCategory(userId: string, categoryId: string): Promise<void> {
    const tree = (await this.categories.list(userId)).data;
    const known = tree.some(
      (category) =>
        category.id === categoryId || category.subcategories.some((sub) => sub.id === categoryId),
    );
    if (!known) throw invalid("categoryId", "Categoria desconhecida.");
  }
}
