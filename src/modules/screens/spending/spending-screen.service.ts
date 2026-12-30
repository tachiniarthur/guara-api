import { Injectable } from "@nestjs/common";
import { PlanLimitsService } from "@/common/plans";
import { AccountsReadService } from "@/modules/accounts/accounts-read.service";
import { AnomaliesService } from "@/modules/anomalies/anomalies.service";
import { BudgetsService } from "@/modules/budgets/budgets.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import { InsightsService } from "@/modules/insights/insights.service";
import { TransactionsReadService } from "@/modules/transactions/transactions-read.service";
import { lastDayOfMonth } from "@/shared/budgets";
import { addMonthsToDayKey, monthKeyInSaoPaulo } from "@/shared/dates";
import type { SpendingScreenResponse } from "@/shared/schemas";
import { toSpendingScreen } from "./spending-screen.mapper";

/** Meses no gráfico de totais, com o mostrado. */
const CHART_MONTHS = 6;
/** O mais longe que os totais mensais alcançam. */
const MAX_MONTHS_BACK = 24;
/** Meses anteriores no ritmo e na média por dia da semana. */
const COMPARED_MONTHS = 3;
const RECENT_TRANSACTIONS = 8;

/** Junta, pelos services dos outros módulos, tudo o que Gastos mostra num mês. */
@Injectable()
export class SpendingScreenService {
  constructor(
    private readonly insights: InsightsService,
    private readonly budgets: BudgetsService,
    private readonly transactions: TransactionsReadService,
    private readonly anomalies: AnomaliesService,
    private readonly accounts: AccountsReadService,
    private readonly categories: CategoriesService,
    private readonly plans: PlanLimitsService,
  ) {}

  async get(
    userId: string,
    requestedMonth: string | undefined,
    now = new Date(),
  ): Promise<SpendingScreenResponse> {
    if (requestedMonth) await this.plans.assertMonth(userId, requestedMonth, now);
    const currentMonth = monthKeyInSaoPaulo(now);
    const month = requestedMonth ?? currentMonth;
    // No mês atual, os últimos lançamentos de qualquer mês (no dia 1º a lista não fica vazia).
    const period = month === currentMonth ? {} : { from: `${month}-01`, to: lastDayOfMonth(month) };
    const [
      daily,
      previousDaily,
      monthly,
      summary,
      budgets,
      transactions,
      pendingAnomalies,
      accounts,
      categories,
    ] = await Promise.all([
      this.insights.daily(userId, month, now),
      this.previousDaily(userId, month, now),
      this.monthlyUntil(userId, month, now),
      this.insights.spending(userId, month, now),
      this.budgets.summary(userId, month, now),
      this.transactions.list(userId, { ...period, limit: RECENT_TRANSACTIONS }),
      this.anomalies.list(userId, { status: "pending" }),
      this.accounts.list(userId),
      this.categories.list(userId),
    ]);
    return toSpendingScreen(
      {
        daily,
        previousDaily,
        monthly,
        summary,
        budgets,
        transactions,
        pendingAnomalies,
        accounts,
        categories,
      },
      now,
    );
  }

  /** Os dias dos meses anteriores que o plano mostra (o Básico não mostra nenhum). */
  private async previousDaily(userId: string, month: string, now: Date) {
    const months = Array.from({ length: COMPARED_MONTHS }, (_, index) =>
      addMonthsToDayKey(`${month}-01`, -(index + 1)).slice(0, 7),
    );
    const visible = await this.plans.filterVisibleMonths(userId, months, now);
    return Promise.all(visible.map((previous) => this.insights.daily(userId, previous, now)));
  }

  /** Totais dos 6 meses até o mostrado, encurtados pelo que o plano mostra. */
  private async monthlyUntil(userId: string, month: string, now: Date) {
    const count = Math.min(MAX_MONTHS_BACK, monthsUntilNow(month, now) + CHART_MONTHS);
    const visibleCount = await this.plans.visibleMonths(userId, count);
    const monthly = await this.insights.monthly(userId, visibleCount, now);
    return {
      ...monthly,
      months: monthly.months.filter((row) => row.month <= month).slice(-CHART_MONTHS),
    };
  }
}

function monthsUntilNow(month: string, now: Date): number {
  const [year, monthNumber] = splitMonth(month);
  const [currentYear, currentMonth] = splitMonth(monthKeyInSaoPaulo(now));
  return (currentYear - year) * 12 + (currentMonth - monthNumber);
}

function splitMonth(month: string): [year: number, month: number] {
  return [Number(month.slice(0, 4)), Number(month.slice(5, 7))];
}
