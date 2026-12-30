import { Injectable } from "@nestjs/common";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { AccountsReadService } from "@/modules/accounts/accounts-read.service";
import { AnomaliesService } from "@/modules/anomalies/anomalies.service";
import { CategoriesService } from "@/modules/categories/categories.service";
import { InsightsService } from "@/modules/insights/insights.service";
import { TransactionsReadService } from "@/modules/transactions/transactions-read.service";
import { categoryNames } from "@/shared/categories";
import { addMonthsToDayKey } from "@/shared/dates";
import {
  PAGINATION_MAX_LIMIT,
  type ReportPeriodId,
  type ReportScreenResponse,
  type ReportTimelineDaysQuery,
  type ReportTimelineDaysResponse,
  type ReportTimelineResponse,
} from "@/shared/schemas";
import { CASH_FLOW_KINDS } from "@/shared/spending";
import { toLabelSources } from "../transactions/transaction-days";
import { type ReportPeriod, getReportPeriod, monthsOf } from "./report-period";
import { toReportScreen } from "./report-screen.mapper";
import { toReportTimeline, toReportTimelineDays } from "./report-timeline.mapper";
import { type ReportUnit, toReportUnits } from "./report-units";

/** Movimentos na linha do tempo curta do relatório. */
const LARGEST_MOVEMENTS = 5;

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
      this.loadUnits(userId, period, now),
      this.insights.daily(userId, undefined, now),
      this.loadPreviousMonth(userId, period, now),
      this.insights.spending(userId, undefined, now),
      this.insights.categoryTotals(userId, period),
      this.transactions.cashFlowHighlights(userId, period, LARGEST_MOVEMENTS),
      this.loadLabels(userId),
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
      accountsTotalCents: labels.accountsTotalCents,
      labels: labels.sources,
      canExport: exportAccess.allowed,
    });
  }

  async getTimeline(
    userId: string,
    periodId: ReportPeriodId,
    now = new Date(),
  ): Promise<ReportTimelineResponse> {
    const period = await this.getVisiblePeriod(userId, periodId, now);
    const [units, accounts, exportAccess] = await Promise.all([
      this.loadUnits(userId, period, now),
      this.accounts.list(userId),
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
    const [units, labels] = await Promise.all([
      this.loadUnits(userId, period, now),
      this.loadLabels(userId),
    ]);
    const page = await this.transactions.search(userId, {
      from: period.from,
      to: period.to,
      kinds: CASH_FLOW_KINDS,
      direction: DIRECTION_OF_KIND[kind],
      ids: kind === "unusual" ? [...labels.sources.unusualIds] : undefined,
      cursor,
      limit: PAGINATION_MAX_LIMIT,
    });
    const history = { period, units, accountsTotalCents: labels.accountsTotalCents };
    return {
      days: toReportTimelineDays(page.data, history, labels.sources),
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

  private async loadUnits(userId: string, period: ReportPeriod, now: Date): Promise<ReportUnit[]> {
    if (period.unit === "month") {
      const monthly = await this.insights.monthly(userId, period.monthCount, now);
      return toReportUnits(period, { daily: [], monthly });
    }
    const daily = await Promise.all(
      monthsOf(period).map((month) => this.insights.daily(userId, month, now)),
    );
    return toReportUnits(period, { daily, monthly: null });
  }

  /** O mês passado, para comparar; `null` quando o plano não mostra. */
  private async loadPreviousMonth(userId: string, { to }: ReportPeriod, now: Date) {
    const previous = addMonthsToDayKey(`${to.slice(0, 7)}-01`, -1).slice(0, 7);
    const [visible] = await this.plans.filterVisibleMonths(userId, [previous], now);
    return visible ? this.insights.daily(userId, visible, now) : null;
  }

  private async loadLabels(userId: string) {
    const [accounts, categories, pendingAnomalies] = await Promise.all([
      this.accounts.list(userId),
      this.categories.list(userId),
      this.anomalies.list(userId, { status: "pending" }),
    ]);
    return {
      accountsTotalCents: accounts.totalCents,
      sources: toLabelSources(accounts.data, categoryNames(categories.data), pendingAnomalies),
    };
  }
}

const DIRECTION_OF_KIND = {
  all: undefined,
  unusual: undefined,
  income: "credit",
  expense: "debit",
} as const satisfies Record<ReportTimelineDaysQuery["kind"], "credit" | "debit" | undefined>;
