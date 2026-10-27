import type { CacheService } from "@/infra/cache";
import type { Database } from "@/infra/database";
import type { AccountBalances, AccountsService } from "@/modules/accounts/accounts.service";
import type { BudgetsService } from "@/modules/budgets/budgets.service";
import type { ConnectionsService } from "@/modules/connections/connections.service";
import type { GoalsService } from "@/modules/goals/goals.service";
import type { InsightsService } from "@/modules/insights/insights.service";
import type { InvestmentsService } from "@/modules/investments/investments.service";
import type { InboxService } from "@/modules/notifications/inbox.service";
import type { PriceAlertsService } from "@/modules/price-alerts/price-alerts.service";
import type { SubscriptionsService } from "@/modules/subscriptions/subscriptions.service";
import { AppException } from "@/common/errors";
import type {
  BudgetSummaryResponse,
  Goal,
  PriceAlert,
  SubscriptionListResponse,
} from "@/shared/schemas";
import {
  goalsBlock,
  investmentsMonthChange,
  monthSpendingBlock,
  netWorthTotal,
  priceAlertsBlock,
  upcomingSubscriptionsBlock,
} from "./dashboard-blocks";
import { DASHBOARD_TTL_SECONDS, DashboardService } from "./dashboard.service";

const NOW = new Date("2026-10-23T15:00:00Z");

describe("investmentsMonthChange", () => {
  it("último ponto contra a foto do fim do mês anterior", () => {
    const points = [
      { date: "2026-09-29", valueCents: 90_000 },
      { date: "2026-09-30", valueCents: 100_000 },
      { date: "2026-10-01", valueCents: 101_000 },
      { date: "2026-10-23", valueCents: 104_500 },
    ];
    expect(investmentsMonthChange(points, "2026-10-23")).toBe(4_500);
  });

  it("null sem foto antes do mês ou sem pontos no mês", () => {
    expect(
      investmentsMonthChange([{ date: "2026-10-05", valueCents: 1 }], "2026-10-23"),
    ).toBeNull();
    expect(
      investmentsMonthChange([{ date: "2026-09-30", valueCents: 1 }], "2026-10-23"),
    ).toBeNull();
    expect(investmentsMonthChange([], "2026-10-23")).toBeNull();
  });
});

const goal = (id: string, targetDate: string, achieved: boolean | null): Goal =>
  ({
    id,
    name: id,
    targetCents: 100_000,
    targetDate,
    progress: { currentCents: 10_000, pct: "10.00", achieved },
  }) as unknown as Goal;

describe("goalsBlock", () => {
  it("conta as atingidas e lista as 3 abertas de prazo mais próximo", () => {
    const block = goalsBlock([
      goal("d", "2030-01-01", null),
      goal("a", "2027-01-01", false),
      goal("x", "2026-12-01", true),
      goal("b", "2028-01-01", false),
      goal("c", "2029-01-01", false),
    ]);
    expect(block.count).toBe(5);
    expect(block.achieved).toBe(1);
    expect(block.items.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });
});

const alert = (id: string, distancePct: string | null, status = "active"): PriceAlert =>
  ({
    id,
    symbol: id.toUpperCase(),
    assetName: null,
    direction: "buy",
    targetPriceCents: 1_000,
    status,
    currentPriceCents: distancePct === null ? null : 1_100,
    distancePct,
  }) as unknown as PriceAlert;

describe("priceAlertsBlock", () => {
  it("os ativos com cotação, do mais perto ao mais longe do alvo", () => {
    const block = priceAlertsBlock(
      [
        alert("a", "-9.50"),
        alert("b", "1.20"),
        alert("c", null),
        alert("d", "-0.80"),
        alert("e", "0.10", "triggered"),
        alert("f", "4.00"),
      ],
      5,
    );
    expect(block.activeCount).toBe(5);
    expect(block.nearTarget.map((item) => item.id)).toEqual(["d", "b", "f"]);
  });
});

const account = (
  type: "checking" | "savings" | "credit_card",
  balanceCents: number | null,
): AccountBalances["accounts"][number] => ({
  id: `${type}-${balanceCents}`,
  connectionId: "c1",
  connectionStatus: "active",
  lastSyncedAt: null,
  type,
  name: type,
  institutionName: "Banco",
  maskedNumber: null,
  balanceCents,
  creditLimitCents: null,
  balanceUpdatedAt: null,
});

describe("netWorthTotal", () => {
  it("soma as contas; sem conta (ou só cartão) fica investimentos + bens", () => {
    const balances = {
      accounts: [account("checking", 1_000), account("credit_card", 500)],
      totalCents: 1_000,
      cardBillsCents: 500,
    };
    expect(netWorthTotal(70_000, balances)).toEqual({ accountsCents: 1_000, totalCents: 71_000 });
    expect(netWorthTotal(70_000, null)).toEqual({ accountsCents: null, totalCents: 70_000 });
    expect(
      netWorthTotal(70_000, {
        accounts: [account("credit_card", 500)],
        totalCents: null,
        cardBillsCents: 500,
      }),
    ).toEqual({ accountsCents: null, totalCents: 70_000 });
  });

  it("conta sem saldo informado: total null, não uma soma pela metade", () => {
    expect(
      netWorthTotal(70_000, {
        accounts: [account("checking", null)],
        totalCents: null,
        cardBillsCents: null,
      }),
    ).toEqual({ accountsCents: null, totalCents: null });
  });
});

const budgetItem = (categoryId: string | null) =>
  ({
    budget: { id: `b-${categoryId}`, categoryId, limitCents: 100_000 },
    categoryName: null,
    spentCents: 85_000,
    remainingCents: 15_000,
    usedPct: "85.00",
    projectedCents: 110_000,
    status: "attention",
    noticesSent: [80],
  }) as BudgetSummaryResponse["items"][number];

describe("monthSpendingBlock", () => {
  it("usa o teto total (sem categoria) e ignora os de categoria", () => {
    const summary = { month: "2026-10", hasAccounts: true, items: [budgetItem("food")] };
    expect(monthSpendingBlock("2026-10", 85_000, summary).budget).toBeNull();
    summary.items.push(budgetItem(null));
    expect(monthSpendingBlock("2026-10", 85_000, summary)).toEqual({
      month: "2026-10",
      spentCents: 85_000,
      budget: {
        id: "b-null",
        limitCents: 100_000,
        remainingCents: 15_000,
        usedPct: "85.00",
        projectedCents: 110_000,
        status: "attention",
      },
    });
  });
});

const subscription = (id: string, nextChargeOn: string | null, status = "active") =>
  ({
    id,
    name: id,
    amountCents: 4_490,
    period: "monthly",
    nextChargeOn,
    status,
  }) as SubscriptionListResponse["data"][number];

describe("upcomingSubscriptionsBlock", () => {
  it("as ativas com cobrança de hoje em diante, da mais próxima, até 3", () => {
    const block = upcomingSubscriptionsBlock(
      {
        data: [
          subscription("a", "2026-11-20"),
          subscription("b", "2026-10-23"),
          subscription("past", "2026-10-22"),
          subscription("c", "2026-11-01"),
          subscription("d", "2026-12-01"),
          subscription("none", null),
          subscription("stopped", "2026-10-25", "stopped"),
        ],
        monthlyTotalCents: 26_940,
      },
      "2026-10-23",
    );
    expect(block.activeCount).toBe(6);
    expect(block.monthlyTotalCents).toBe(26_940);
    expect(block.items.map((item) => item.id)).toEqual(["b", "c", "a"]);
  });
});

describe("DashboardService", () => {
  function setup(
    overrides: {
      investments?: Partial<InvestmentsService>;
      balances?: AccountBalances | null;
      spentCents?: number | null;
    } = {},
  ) {
    const store = new Map<string, { value: unknown; ttl: number }>();
    const cache = {
      get: (key: string) => Promise.resolve(store.get(key)?.value ?? null),
      set: (key: string, value: unknown, ttl: number) => {
        store.set(key, { value, ttl });
        return Promise.resolve();
      },
    } as unknown as CacheService;
    const investments = {
      summary: () =>
        Promise.resolve({
          investedCents: 50_000,
          belongings: { netCents: 20_000 },
          totalNetWorthCents: 70_000,
        }),
      evolution: () => Promise.resolve({ points: [] }),
      ...overrides.investments,
    } as unknown as InvestmentsService;
    const goals = { list: () => Promise.resolve({ data: [] }) } as unknown as GoalsService;
    const priceAlerts = {
      list: () => Promise.resolve({ data: [], activeCount: 0, limit: null }),
    } as unknown as PriceAlertsService;
    const inbox = { unreadCount: () => Promise.resolve({ count: 2 }) } as unknown as InboxService;
    const database = {
      withUser: (_userId: string, fn: (tx: unknown) => Promise<unknown>) => fn({}),
    } as unknown as Database;
    const accounts = {
      balances: () => Promise.resolve(overrides.balances ?? null),
    } as unknown as AccountsService;
    const connections = {
      summary: () =>
        Promise.resolve({
          connected: overrides.balances ? 1 : 0,
          needsAttention: 0,
          nextConsentExpiresAt: null,
          lastSyncedAt: null,
        }),
    } as unknown as ConnectionsService;
    const insights = {
      spending: () =>
        Promise.resolve({ month: "2026-10", spentCents: overrides.spentCents ?? null }),
    } as unknown as InsightsService;
    const budgets = {
      summary: () => Promise.resolve({ month: "2026-10", hasAccounts: true, items: [] }),
    } as unknown as BudgetsService;
    const subscriptions = {
      list: () => Promise.resolve({ data: [], monthlyTotalCents: 0 }),
    } as unknown as SubscriptionsService;
    const service = new DashboardService(
      cache,
      investments,
      goals,
      priceAlerts,
      inbox,
      database,
      accounts,
      connections,
      insights,
      budgets,
      subscriptions,
    );
    return { service, store };
  }

  it("monta os blocos, sem conta deixa contas e gasto como not_connected e guarda 60 s", async () => {
    const { service, store } = setup();
    const response = await service.get("user", NOW);
    expect(response.netWorth).toEqual({
      data: {
        investedCents: 50_000,
        belongingsNetCents: 20_000,
        accountsCents: null,
        totalCents: 70_000,
        investmentsMonthChangeCents: null,
      },
      reason: null,
    });
    expect(response.accounts).toEqual({ data: null, reason: "not_connected" });
    expect(response.monthSpending).toEqual({ data: null, reason: "not_connected" });
    expect(response.upcomingSubscriptions.data).toEqual({
      activeCount: 0,
      monthlyTotalCents: 0,
      items: [],
    });
    expect(response.connectBanks.data).toMatchObject({ connected: 0, needsAttention: 0 });
    expect(response.notifications).toEqual({ data: { unreadCount: 2 }, reason: null });
    expect(store.get("dashboard:user")?.ttl).toBe(DASHBOARD_TTL_SECONDS);
  });

  it("um bloco que falha vira unavailable, os outros seguem e nada vai para o cache", async () => {
    const { service, store } = setup({
      investments: { summary: () => Promise.reject(AppException.upstreamUnavailable()) },
    });
    const response = await service.get("user", NOW);
    expect(response.netWorth).toEqual({ data: null, reason: "unavailable" });
    expect(response.notifications.data).toEqual({ unreadCount: 2 });
    expect(store.size).toBe(0);
  });

  it("erro inesperado num bloco também não derruba o painel", async () => {
    const { service } = setup({
      investments: { summary: () => Promise.reject(new Error("bug")) },
    });
    await expect(service.get("user", NOW)).resolves.toMatchObject({
      netWorth: { data: null, reason: "unavailable" },
    });
  });

  it("com conta: saldo no patrimônio, contas e gasto do mês", async () => {
    const { service } = setup({
      balances: {
        accounts: [account("checking", 12_000)],
        totalCents: 12_000,
        cardBillsCents: null,
      },
      spentCents: 45_000,
    });
    const response = await service.get("user", NOW);
    expect(response.netWorth.data).toMatchObject({ accountsCents: 12_000, totalCents: 82_000 });
    expect(response.accounts.data).toMatchObject({ totalCents: 12_000, cardBillsCents: null });
    expect(response.monthSpending).toEqual({
      data: { month: "2026-10", spentCents: 45_000, budget: null },
      reason: null,
    });
  });
});
