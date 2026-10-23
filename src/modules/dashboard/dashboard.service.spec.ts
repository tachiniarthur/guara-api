import type { CacheService } from "@/infra/cache";
import type { GoalsService } from "@/modules/goals/goals.service";
import type { InvestmentsService } from "@/modules/investments/investments.service";
import type { InboxService } from "@/modules/notifications/inbox.service";
import type { PriceAlertsService } from "@/modules/price-alerts/price-alerts.service";
import { AppException } from "@/common/errors";
import type { Goal, PriceAlert } from "@/shared/schemas";
import { goalsBlock, investmentsMonthChange, priceAlertsBlock } from "./dashboard-blocks";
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

describe("DashboardService", () => {
  function setup(overrides: { investments?: Partial<InvestmentsService> } = {}) {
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
    const service = new DashboardService(cache, investments, goals, priceAlerts, inbox);
    return { service, store };
  }

  it("monta os blocos, deixa os do Open Finance como coming_soon e guarda 60 s", async () => {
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
    expect(response.accounts).toEqual({ data: null, reason: "coming_soon" });
    expect(response.monthSpending.reason).toBe("coming_soon");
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
});
