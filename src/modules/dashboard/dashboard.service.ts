import { Injectable, Logger } from "@nestjs/common";
import { AppException, ErrorCode } from "@/common/errors";
import { CacheService } from "@/infra/cache";
import { Database } from "@/infra/database";
import { AccountsService } from "@/modules/accounts/accounts.service";
import { BudgetsService } from "@/modules/budgets/budgets.service";
import { ConnectionsService } from "@/modules/connections/connections.service";
import { GoalsService } from "@/modules/goals/goals.service";
import { InsightsService } from "@/modules/insights/insights.service";
import { InvestmentsService } from "@/modules/investments/investments.service";
import { InboxService } from "@/modules/notifications/inbox.service";
import { PriceAlertsService } from "@/modules/price-alerts/price-alerts.service";
import { SubscriptionsService } from "@/modules/subscriptions/subscriptions.service";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type { DashboardBlockReason, DashboardResponse } from "@/shared/schemas";
import {
  accountsBlock,
  connectBanksBlock,
  goalsBlock,
  investmentsMonthChange,
  monthSpendingBlock,
  netWorthTotal,
  priceAlertsBlock,
  upcomingSubscriptionsBlock,
} from "./dashboard-blocks";

/** Chave do cache do painel do usuário (a exclusão de conta apaga). */
export const dashboardCacheKey = (userId: string) => `dashboard:${userId}`;

/** Cache do painel por usuário. PROVISÓRIO. */
export const DASHBOARD_TTL_SECONDS = 60;

type Block<T> = { data: T | null; reason: DashboardBlockReason };

const ok = <T>(data: T): Block<T> => ({ data, reason: null });
const NOT_CONNECTED = { data: null, reason: "not_connected" } as const;

/**
 * Tela inicial numa chamada (E13). Cada bloco é independente: um que falha vira
 * `{ data: null, reason: "unavailable" }` e os outros seguem; o painel nunca dá 500 inteiro. Só
 * usa os services exportados dos outros módulos (contas e conexões do C1, gastos da E06, teto da
 * E08, assinaturas da E07). Sem conta conectada, contas e gasto do mês vêm `not_connected`.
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
    private readonly database: Database,
    private readonly accounts: AccountsService,
    private readonly connections: ConnectionsService,
    private readonly insights: InsightsService,
    private readonly budgets: BudgetsService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  async get(userId: string, now = new Date()): Promise<DashboardResponse> {
    const key = dashboardCacheKey(userId);
    const cached = await this.cache.get<DashboardResponse>(key);
    if (cached) return cached;

    const today = dayKeyInSaoPaulo(now);
    // Saldos lidos uma vez: patrimônio e contas usam os mesmos (se falhar, os dois ficam
    // `unavailable`).
    const balances = this.database.withUser(userId, (tx) => this.accounts.balances(tx, userId));
    const [
      netWorth,
      accounts,
      monthSpending,
      upcomingSubscriptions,
      connectBanks,
      goals,
      priceAlerts,
      notifications,
    ] = await Promise.all([
      this.block("netWorth", async () => {
        const [summary, evolution, current] = await Promise.all([
          this.investments.summary(userId, now),
          this.investments.evolution(userId, { period: "6m" }, now),
          balances,
        ]);
        return ok({
          investedCents: summary.investedCents,
          belongingsNetCents: summary.belongings.netCents,
          ...netWorthTotal(summary.totalNetWorthCents, current),
          investmentsMonthChangeCents: investmentsMonthChange(evolution.points, today),
        });
      }),
      this.block("accounts", async () => {
        const current = await balances;
        return current ? ok(accountsBlock(current)) : NOT_CONNECTED;
      }),
      this.block("monthSpending", async () => {
        const [spending, budgets] = await Promise.all([
          this.insights.spending(userId, undefined, now),
          this.budgets.summary(userId, undefined, now),
        ]);
        if (spending.spentCents === null) return NOT_CONNECTED;
        return ok(monthSpendingBlock(spending.month, spending.spentCents, budgets));
      }),
      this.block("upcomingSubscriptions", async () =>
        ok(upcomingSubscriptionsBlock(await this.subscriptions.list(userId, {}, now), today)),
      ),
      this.block("connectBanks", async () =>
        ok(
          connectBanksBlock(
            await this.database.withUser(userId, (tx) => this.connections.summary(tx, userId)),
          ),
        ),
      ),
      this.block("goals", async () => ok(goalsBlock((await this.goals.list(userId, now)).data))),
      this.block("priceAlerts", async () => {
        const list = await this.priceAlerts.list(userId, { status: "active" });
        return ok(priceAlertsBlock(list.data, list.activeCount));
      }),
      this.block("notifications", async () =>
        ok({ unreadCount: (await this.inbox.unreadCount(userId)).count }),
      ),
    ]);

    const response: DashboardResponse = {
      generatedAt: now.toISOString(),
      netWorth,
      accounts,
      monthSpending,
      upcomingSubscriptions,
      connectBanks,
      goals,
      priceAlerts,
      notifications,
    };
    // Painel com bloco falho não fica no cache: a próxima chamada tenta de novo.
    const failed = Object.values(response).some(
      (item) => typeof item === "object" && item.reason === "unavailable",
    );
    if (!failed) await this.cache.set(key, response, DASHBOARD_TTL_SECONDS);
    return response;
  }

  private async block<T>(name: string, load: () => Promise<Block<T>>): Promise<Block<T>> {
    try {
      return await load();
    } catch (error) {
      const upstream =
        error instanceof AppException && error.code === ErrorCode.UPSTREAM_UNAVAILABLE;
      if (upstream) this.logger.warn({ block: name }, "bloco do painel sem fonte agora");
      else this.logger.error({ block: name, err: error }, "falha num bloco do painel");
      return { data: null, reason: "unavailable" };
    }
  }
}
