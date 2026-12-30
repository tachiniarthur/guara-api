import { Injectable } from "@nestjs/common";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { AccountsReadService } from "@/modules/accounts/accounts-read.service";
import { AnomaliesService } from "@/modules/anomalies/anomalies.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import { InsightsService } from "@/modules/insights/insights.service";
import { TransactionsReadService } from "@/modules/transactions/transactions-read.service";
import { categoryNames } from "@/shared/categories";
import { addMonthsToMonthKey, monthKeyInSaoPaulo } from "@/shared/dates";
import {
  PAGINATION_MAX_LIMIT,
  type AccountListResponse,
  type ReportPeriodId,
  type ReportScreenResponse,
  type ReportTimelineDaysQuery,
  type ReportTimelineDaysResponse,
  type ReportTimelineResponse,
  type SpendingDailyResponse,
} from "@/shared/schemas";
import { CASH_FLOW_KINDS } from "@/shared/spending";
import { toLabelSources } from "../transactions/transaction-days";
import { type ReportPeriod, getReportPeriod, monthsOf } from "./report-period";
import { toReportScreen } from "./report-screen.mapper";
import { toReportTimeline, toReportTimelineDays } from "./report-timeline.mapper";
import { type ReportUnit, toReportUnits } from "./report-units";

/** Movimentos na linha do tempo curta do relatório. */
const LARGEST_MOVEMENTS = 5;

type DaysLoader = (month: string) => Promise<SpendingDailyResponse>;

interface UnitsRequest {
  period: ReportPeriod;
  accounts: AccountListResponse;
  loadDays: DaysLoader;
}

/** O relatório de um período e a linha do tempo completa dele. */
@Injectable()
export class ReportScreenService {
  constructor(
    private readonly insights: InsightsService,
    private readonly transactions: TransactionsReadService,
    private readonly accounts: AccountsReadService,
    private readonly categories: CategoriesService,
    private readonly anomalies: AnomaliesService,
    private readonly plans: PlanLimitsService,
  ) {}

  async get(
    userId: string,
    periodId: ReportPeriodId,
    now = new Date(),
  ): Promise<ReportScreenResponse> {
    const period = await this.getVisiblePeriod(userId, periodId, now);
    const accounts = await this.accounts.list(userId);
    const loadDays = this.createDaysLoader(userId, now);
    const [
      units,
      currentMonth,
      previousMonth,
      summary,
      categoryTotals,
      highlights,
      labels,
      exportAccess,
    ] = await Promise.all([
      this.loadUnits(userId, { period, accounts, loadDays }, now),
      loadDays(monthKeyInSaoPaulo(now)),
      this.loadPreviousMonth(userId, { period, loadDays }, now),
      this.insights.spending(userId, undefined, now),
      this.insights.categoryTotals(userId, period),
      this.transactions.cashFlowHighlights(userId, period, LARGEST_MOVEMENTS),
      this.loadLabels(userId, accounts),
      this.plans.check(userId, PlanFeature.EXPORTS),
    ]);
    return toReportScreen({
      period,
      units,
      currentMonth,
      previousMonth,
      summary,
      categoryTotals,
      movements: highlights,
      largestByDay: highlights.largestByDay,
      accountsTotalCents: accounts.totalCents,
      labels,
      canExport: exportAccess.allowed,
    });
  }

  async getTimeline(
    userId: string,
    periodId: ReportPeriodId,
    now = new Date(),
  ): Promise<ReportTimelineResponse> {
    const period = await this.getVisiblePeriod(userId, periodId, now);
    const accounts = await this.accounts.list(userId);
    const loadDays = this.createDaysLoader(userId, now);
    const [units, exportAccess] = await Promise.all([
      this.loadUnits(userId, { period, accounts, loadDays }, now),
      this.plans.check(userId, PlanFeature.EXPORTS),
    ]);
    return toReportTimeline({
      period,
      units,
      accountsTotalCents: accounts.totalCents,
      canExport: exportAccess.allowed,
    });
  }

  async listTimelineDays(
    userId: string,
    { period: periodId, kind, cursor }: ReportTimelineDaysQuery,
    now = new Date(),
  ): Promise<ReportTimelineDaysResponse> {
    const period = await this.getVisiblePeriod(userId, periodId, now);
    const accounts = await this.accounts.list(userId);
    const loadDays = this.createDaysLoader(userId, now);
    const [units, labels] = await Promise.all([
      // Só a linha do tempo por dia mostra o saldo no fim de cada um.
      period.unit === "day" ? this.loadUnits(userId, { period, accounts, loadDays }, now) : [],
      this.loadLabels(userId, accounts),
    ]);
    const page = await this.transactions.search(userId, {
      from: period.from,
      to: period.to,
      kinds: CASH_FLOW_KINDS,
      direction: DIRECTION_OF_KIND[kind],
      ids: kind === "unusual" ? [...labels.unusualIds] : undefined,
      cursor,
      limit: PAGINATION_MAX_LIMIT,
    });
    const history = { period, units, accountsTotalCents: accounts.totalCents };
    return {
      days: toReportTimelineDays(page.data, history, labels),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * O período pedido, se o plano mostrar todos os meses dele (403 senão). Os 7 dias começam no
   * dia 1º quando o plano não mostra o mês passado.
   */
  private async getVisiblePeriod(
    userId: string,
    periodId: ReportPeriodId,
    now: Date,
  ): Promise<ReportPeriod> {
    const period = getReportPeriod(periodId, now);
    const months = monthsOf(period);
    if (periodId !== "7d") {
      await this.plans.assertMonth(userId, period.from.slice(0, 7), now);
      return period;
    }
    const [firstVisible] = await this.plans.filterVisibleMonths(userId, months, now);
    if (!firstVisible || firstVisible === months[0]) return period;
    return { ...period, from: `${firstVisible}-01` };
  }

  /** Entradas e saídas por dia de um mês; cada mês é lido uma vez só por pedido. */
  private createDaysLoader(userId: string, now: Date): DaysLoader {
    const loaded = new Map<string, Promise<SpendingDailyResponse>>();
    return (month) => {
      const days = loaded.get(month) ?? this.insights.daily(userId, month, now);
      loaded.set(month, days);
      return days;
    };
  }

  private async loadUnits(
    userId: string,
    { period, accounts, loadDays }: UnitsRequest,
    now: Date,
  ): Promise<ReportUnit[]> {
    const isMonthly = period.unit === "month";
    const [accountsNetByDay, monthly, daily] = await Promise.all([
      this.loadAccountsNet(userId, period, accounts),
      isMonthly ? this.insights.monthly(userId, period.monthCount, now) : null,
      isMonthly ? [] : Promise.all(monthsOf(period).map(loadDays)),
    ]);
    return toReportUnits(period, { daily, monthly, accountsNetByDay });
  }

  /** O que mudou nas contas que formam o saldo (os cartões não entram nele). */
  private async loadAccountsNet(
    userId: string,
    period: ReportPeriod,
    { totalCents, data }: AccountListResponse,
  ): Promise<Map<string, number> | null> {
    if (totalCents === null) return null;
    const accountIds = data.filter(({ type }) => type !== "credit_card").map(({ id }) => id);
    return this.transactions.accountsNetByDay(userId, period, accountIds);
  }

  /** O mês passado, para comparar; `null` quando o plano não mostra. */
  private async loadPreviousMonth(
    userId: string,
    { period, loadDays }: Pick<UnitsRequest, "period" | "loadDays">,
    now: Date,
  ): Promise<SpendingDailyResponse | null> {
    const previous = addMonthsToMonthKey(period.to.slice(0, 7), -1);
    const [visible] = await this.plans.filterVisibleMonths(userId, [previous], now);
    return visible ? loadDays(visible) : null;
  }

  private async loadLabels(userId: string, accounts: AccountListResponse) {
    const [categories, pendingAnomalies] = await Promise.all([
      this.categories.list(userId),
      this.anomalies.list(userId, { status: "pending" }),
    ]);
    return toLabelSources(accounts.data, categoryNames(categories.data), pendingAnomalies);
  }
}

const DIRECTION_OF_KIND = {
  all: undefined,
  unusual: undefined,
  income: "credit",
  expense: "debit",
} as const satisfies Record<ReportTimelineDaysQuery["kind"], "credit" | "debit" | undefined>;
