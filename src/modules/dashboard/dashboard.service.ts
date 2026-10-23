import { Injectable, Logger } from "@nestjs/common";
import { AppException, ErrorCode } from "@/common/errors";
import { CacheService } from "@/infra/cache";
import { GoalsService } from "@/modules/goals/goals.service";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { InboxService } from "@/modules/notifications/inbox.service";
import { PriceAlertsService } from "@/modules/price-alerts/price-alerts.service";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type { DashboardBlockReason, DashboardResponse } from "@/shared/schemas";
import { goalsBlock, investmentsMonthChange, priceAlertsBlock } from "./dashboard-blocks";

/** Cache do painel por usuário. PROVISÓRIO. */
export const DASHBOARD_TTL_SECONDS = 60;

type Block<T> = { data: T | null; reason: DashboardBlockReason };

const COMING_SOON = { data: null, reason: "coming_soon" } as const;

/**
 * Tela inicial numa chamada (E13). Cada bloco é independente: um que falha vira
 * `{ data: null, reason: "unavailable" }` e os outros seguem; o painel nunca dá 500 inteiro. Só
 * usa os services exportados dos outros módulos. Contas, gastos, assinaturas e o card de conectar
 * bancos ficam `coming_soon` até os contratos do Open Finance (C1, E06, E07, E08) chegarem.
 */
@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(
    private readonly cache: CacheService,
    private readonly investments: InvestmentsService,
    private readonly goals: GoalsService,
    private readonly priceAlerts: PriceAlertsService,
    private readonly inbox: InboxService,
  ) {}

  async get(userId: string, now = new Date()): Promise<DashboardResponse> {
    const key = `dashboard:${userId}`;
    const cached = await this.cache.get<DashboardResponse>(key);
    if (cached) return cached;

    const today = dayKeyInSaoPaulo(now);
    const [netWorth, goals, priceAlerts, notifications] = await Promise.all([
      this.block("netWorth", async () => {
        const [summary, evolution] = await Promise.all([
          this.investments.summary(userId, now),
          this.investments.evolution(userId, { period: "6m" }, now),
        ]);
        return {
          investedCents: summary.investedCents,
          belongingsNetCents: summary.belongings.netCents,
          accountsCents: null,
          totalCents: summary.totalNetWorthCents,
          investmentsMonthChangeCents: investmentsMonthChange(evolution.points, today),
        };
      }),
      this.block("goals", async () => goalsBlock((await this.goals.list(userId, now)).data)),
      this.block("priceAlerts", async () => {
        const list = await this.priceAlerts.list(userId, { status: "active" });
        return priceAlertsBlock(list.data, list.activeCount);
      }),
      this.block("notifications", async () => ({
        unreadCount: (await this.inbox.unreadCount(userId)).count,
      })),
    ]);

    const response: DashboardResponse = {
      generatedAt: now.toISOString(),
      netWorth,
      accounts: COMING_SOON,
      monthSpending: COMING_SOON,
      upcomingSubscriptions: COMING_SOON,
      connectBanks: COMING_SOON,
      goals,
      priceAlerts,
      notifications,
    };
    // Painel com bloco falho não fica no cache: a próxima chamada tenta de novo.
    const failed = [netWorth, goals, priceAlerts, notifications].some(
      (item) => item.reason === "unavailable",
    );
    if (!failed) await this.cache.set(key, response, DASHBOARD_TTL_SECONDS);
    return response;
  }

  private async block<T>(name: string, load: () => Promise<T>): Promise<Block<T>> {
    try {
      return { data: await load(), reason: null };
    } catch (error) {
      const upstream =
        error instanceof AppException && error.code === ErrorCode.UPSTREAM_UNAVAILABLE;
      if (upstream) this.logger.warn({ block: name }, "bloco do painel sem fonte agora");
      else this.logger.error({ block: name, err: error }, "falha num bloco do painel");
      return { data: null, reason: "unavailable" };
    }
  }
}
