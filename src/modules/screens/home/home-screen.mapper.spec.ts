import type { HomeScreenResponse } from "@/shared/schemas";
import { type HomeSources, toHomeScreen } from "./home-screen.mapper";

const now = new Date("2026-11-05T15:00:00-03:00");
const block = <T>(data: T) => ({ data, reason: null });

/** Só os campos que a tela lê; o resto do contrato de cada rota não importa aqui. */
const sources = {
  dashboard: {
    netWorth: block({ investedCents: 5_000_000, investmentsMonthChangeCents: 100_000 }),
    accounts: block({
      totalCents: 1_248_032,
      items: [
        { type: "checking", institutionName: "Banco Dev" },
        { type: "credit_card", institutionName: "Banco Dev" },
      ],
    }),
    monthSpending: block({ spentCents: 300_000, budget: { projectedCents: 650_000 } }),
    upcomingSubscriptions: block({
      activeCount: 4,
      monthlyTotalCents: 15_490,
      items: [{ id: "s1", name: "Netflix", amountCents: 4_490, nextChargeOn: "2026-11-08" }],
    }),
    connectBanks: block({ connected: 1, lastSyncedAt: "2026-11-05T17:55:00Z" }),
    goals: block({
      count: 2,
      items: [
        {
          id: "g1",
          name: "Reserva",
          targetCents: 3_000_000,
          currentCents: 1_500_000,
          pct: "50.00",
        },
      ],
    }),
    priceAlerts: block({
      activeCount: 3,
      nearTarget: [
        {
          id: "a1",
          symbol: "PETR4",
          currency: "BRL",
          direction: "buy",
          targetPriceCents: 3_400,
          currentPriceCents: 3_782,
          distancePct: "10.10",
        },
      ],
    }),
    notifications: block({ unreadCount: 2 }),
  },
  daily: {
    hasAccounts: true,
    month: "2026-11",
    daysInMonth: 30,
    throughDay: 5,
    days: [
      { day: 1, incomeCents: 0, spentCents: 10_000 },
      { day: 2, incomeCents: 0, spentCents: 0 },
      { day: 3, incomeCents: 720_000, spentCents: 50_000 },
      { day: 4, incomeCents: 0, spentCents: 240_000 },
      { day: 5, incomeCents: 0, spentCents: 0 },
    ],
  },
  monthly: {
    hasAccounts: true,
    months: [
      { month: "2026-10", spentCents: 400_000, incomeCents: 800_000, balanceCents: 400_000 },
      { month: "2026-11", spentCents: 300_000, incomeCents: 720_000, balanceCents: 420_000 },
    ],
  },
  spending: { categories: [{ categoryId: "food", name: "Alimentação", spentCents: 74_200 }] },
  budgets: {
    items: [
      {
        budget: { id: "b1", categoryId: "food", limitCents: 100_000 },
        categoryName: "Alimentação",
        remainingCents: 25_800,
        usedPct: "74.20",
        status: "ok",
      },
      {
        budget: { id: "b2", categoryId: "transport", limitCents: 45_000 },
        categoryName: "Transporte",
        remainingCents: 6_360,
        usedPct: "85.90",
        status: "attention",
      },
    ],
  },
  transactions: {
    data: [
      {
        id: "t1",
        occurredOn: "2026-11-04",
        amountCents: 1_890,
        direction: "debit",
        description: "PADARIA",
        merchantName: "Padaria",
        categoryId: "bakery",
      },
    ],
  },
  anomalies: { data: [] },
  subscriptions: {
    data: [
      {
        id: "s1",
        name: "Netflix",
        amountCents: 4_490,
        nextChargeOn: "2026-11-08",
        status: "active",
        priceIncrease: { previousAmountCents: 3_990 },
      },
    ],
  },
  allocation: {
    items: [
      { assetClass: "fixed_income", label: "Renda fixa", currentPct: "60.00" },
      { assetClass: "equities", label: "Renda variável", currentPct: "40.00" },
      { assetClass: "alternatives", label: "Alternativos", currentPct: "0.00" },
    ],
  },
  goals: {
    data: [{ progress: { currentCents: 1_500_000 } }, { progress: { currentCents: 500_000 } }],
  },
  categories: {
    data: [
      {
        id: "food",
        name: "Alimentação",
        subcategories: [{ id: "bakery", name: "Padaria e café" }],
      },
    ],
  },
  me: { displayName: "Gabriel Rodrigues" },
} as unknown as HomeSources;

/** O Intl separa "R$" do número com espaço que não quebra; nos textos esperados vai o comum. */
const withPlainSpaces = (screen: HomeScreenResponse): HomeScreenResponse =>
  JSON.parse(JSON.stringify(screen).replaceAll("\u00a0", " ")) as HomeScreenResponse;

describe("toHomeScreen", () => {
  const screen = withPlainSpaces(toHomeScreen(sources, now));

  it("saudação, data, mês e atualização", () => {
    expect(screen.greeting).toBe("Boa tarde, Gabriel.");
    expect(screen.dateLabel).toBe("Quinta, 5 de novembro");
    expect(screen.updatedLabel).toBe("Atualizado há 5 min · 1 banco");
    expect(screen.month).toEqual({
      name: "novembro",
      short: "Nov 2026",
      long: "Novembro 2026",
    });
  });

  it("resumo compara com o mês anterior", () => {
    expect(screen.summary.balanceLabel).toBe("Saldo em 1 banco");
    expect(screen.summary.balance).toEqual({ cents: 1_248_032, formatted: "R$ 12.480,32" });
    expect(screen.summary.rows.map((row) => row.changeLabel)).toEqual([
      "−10% vs outubro",
      "−25% vs outubro",
      "+R$ 200 vs outubro",
    ]);
  });

  it("primeiro mês da conta: mostra o mês atual, sem comparação", () => {
    const monthly = { ...sources.monthly, months: sources.monthly.months.slice(-1) };
    const { rows } = withPlainSpaces(toHomeScreen({ ...sources, monthly }, now)).summary;
    expect(rows.map((row) => row.amount.formatted)).toEqual([
      "R$ 7.200,00",
      "R$ 3.000,00",
      "R$ 4.200,00",
    ]);
    expect(rows.map((row) => row.changeLabel)).toEqual(["—", "—", "—"]);
  });

  it("gráfico do mês acumula os dias, com a previsão do teto total", () => {
    expect(screen.cashFlow.month).toMatchObject({
      pointCount: 30,
      currentPoint: 5,
      accumulatedIncomeCents: [0, 0, 720_000, 720_000, 720_000],
      accumulatedSpentCents: [10_000, 10_000, 60_000, 300_000, 300_000],
      projectedSpentCents: 650_000,
      description:
        "Entradas e saídas acumuladas em novembro. Entrou R$ 7.200 e saiu R$ 3.000 até hoje; " +
        "sobraram R$ 4.200. Previsão de saídas no fim do mês: cerca de R$ 6.500.",
    });
  });

  it("gráfico do ano acumula do primeiro mês com histórico ao atual", () => {
    expect(screen.cashFlow.year).toMatchObject({
      pointCount: 12,
      firstPoint: 10,
      currentPoint: 11,
      accumulatedIncomeCents: [800_000, 1_520_000],
      accumulatedSpentCents: [400_000, 700_000],
      projectedSpentCents: null,
      balanceLabel: "Sobrou R$ 8.200",
    });
    expect(screen.cashFlow.year?.description).toContain("acumuladas em 2026, desde outubro.");
  });

  it("visão geral dos investimentos, metas e alertas", () => {
    expect(screen.overview.investments.caption).toBe("+R$ 1.000,00 em novembro (+2%)");
    expect(screen.overview.investments.allocation.map((slice) => slice.label)).toEqual([
      "Renda fixa",
      "Renda variável",
    ]);
    expect(screen.overview.goals.saved.formatted).toBe("R$ 20.000,00");
    expect(screen.overview.goals.caption).toBe("guardados em 2 metas");
    expect(screen.overview.priceAlerts.nearest).toMatchObject({
      distanceLabel: "Faltam 10,1%",
      progressPct: 90,
      condition: "Quando cair a R$ 34,00 · agora R$ 37,82",
    });
  });

  it("alerta de ação dos EUA mostra os preços em dólar", () => {
    const [alert] = sources.dashboard.priceAlerts.data!.nearTarget;
    const usdAlert = { ...alert!, symbol: "AAPL", currency: "USD", direction: "sell" as const };
    const dashboard = {
      ...sources.dashboard,
      priceAlerts: block({ activeCount: 1, nearTarget: [usdAlert] }),
    };
    const usScreen = withPlainSpaces(toHomeScreen({ ...sources, dashboard }, now));
    expect(usScreen.overview.priceAlerts.nearest?.condition).toBe(
      "Quando subir a US$ 34,00 · agora US$ 37,82",
    );
  });

  it("categorias com teto e lançamentos com o nome da subcategoria", () => {
    expect(screen.categoryBudgets).toEqual([
      {
        categoryId: "food",
        name: "Alimentação",
        spent: { cents: 74_200, formatted: "R$ 742" },
        limit: { cents: 100_000, formatted: "R$ 1.000" },
        usedPct: 74,
      },
    ]);
    expect(screen.recentTransactions[0]).toMatchObject({
      description: "Padaria",
      detail: "Padaria e café · Ontem",
      direction: "debit",
      amount: { cents: -1_890, formatted: "−R$ 18,90" },
    });
  });

  it("pendências: fora do padrão, teto estourado, teto perto do limite e assinatura que subiu", () => {
    const anomaly = {
      id: "an1",
      reasons: ["amount"],
      transaction: {
        id: "t9",
        occurredAt: "2026-11-05T11:40:00Z",
        amountCents: 37_949,
        description: "VIDA PLENA",
        merchantName: "Vida Plena",
      },
    };
    const exceeded = {
      budget: { id: "b3", categoryId: "pets", limitCents: 30_000 },
      categoryName: "Pets",
      remainingCents: -7_243,
      usedPct: "124.10",
      status: "exceeded",
    };
    const pending = withPlainSpaces(
      toHomeScreen(
        {
          ...sources,
          anomalies: { data: [anomaly] },
          budgets: { items: [...sources.budgets.items, exceeded] },
        } as unknown as HomeSources,
        now,
      ),
    ).pendingItems;
    expect(pending.map((item) => item.title)).toEqual([
      "Compra de R$ 379,49 às 08:40",
      "Pets passou do teto",
      "Transporte chegou a 85,9% do teto",
      "Netflix subiu R$ 5,00",
    ]);
    expect(pending.map((item) => item.isUrgent)).toEqual([true, false, false, false]);
    expect(pending[0]?.transactionId).toBe("t9");
  });
});
