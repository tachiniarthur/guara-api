import type { PortfolioOverview } from "@/modules/investments/investments.service";
import type {
  AllocationResponse,
  Belonging,
  EvolutionResponse,
  InvestorProfile,
  Position,
} from "@/shared/schemas";
import { toAllocationView } from "./allocation-view";
import { toBelongingPreview, toBelongingScreen } from "./belonging-screen.mapper";
import { toExposure } from "./country-exposure";
import {
  toDuplicatesScreen,
  toInvestmentsScreen,
  toPositionsScreen,
} from "./investments-screen.mapper";
import { monthChangeLabel } from "./month-change";
import { toPerformanceScreen } from "./performance.mapper";
import { manualDepositOf, positionOf, usStockOf } from "./testing";

const now = new Date("2026-11-16T15:00:00-03:00");

function overviewOf(positions: Position[], investedCents: number): PortfolioOverview {
  return {
    summary: {
      investedCents,
      monthChangeCents: 20_000,
      year: 2026,
      contributionsYearCents: 1_100_000,
      dividendsYearCents: null,
      totalNetWorthCents: investedCents,
      belongings: { netCents: 0 },
    },
    positions: {
      groupBy: "class",
      data: positions,
      groups: [
        {
          assetClass: "equities",
          label: "Ações",
          valueCents: investedCents,
          pct: "100",
          positions,
        },
      ],
    },
    allocation: { profile: null, investedCents, unvaluedPositions: 0, items: [] },
    duplicates: { data: [] },
  } as unknown as PortfolioOverview;
}

describe("visão geral dos investimentos", () => {
  it("mostra as oito maiores e soma as demais", () => {
    const positions = Array.from({ length: 10 }, (_, index) =>
      positionOf({ id: `p${index}`, valueCents: 10_000 }),
    );
    const screen = toInvestmentsScreen(
      { overview: overviewOf(positions, 100_000), profile: null, belongings: [], priceAlerts: [] },
      now,
    );
    expect(screen.isEmpty).toBe(false);
    expect(screen.updatedLabel).toBe("Valores de 16/11");
    expect(screen.positions.countLabel).toBe("10 posições");
    expect(screen.positions.classes[0]).toMatchObject({ countLabel: "10 posições" });
    expect(screen.positions.classes[0]?.positions).toHaveLength(8);
    expect(screen.positions.others).toEqual({
      label: "Outras 2 posições",
      total: { cents: 20_000, formatted: "R$\u00a0200,00" },
      share: { value: 20, formatted: "20%" },
    });
    expect(screen.portfolio.monthChange).toEqual({
      label: "+R$\u00a0200,00 em novembro (+25%)",
      direction: "up",
    });
    expect(screen.portfolio.stats[0]?.detail).toBe("R$\u00a01.000 por mês, em média");
  });

  it("conta sem nada é vazia, sem divisão por zero", () => {
    const screen = toInvestmentsScreen(
      { overview: overviewOf([], 0), profile: null, belongings: [], priceAlerts: [] },
      now,
    );
    expect(screen).toMatchObject({
      isEmpty: true,
      updatedLabel: "Sem valores atualizados",
      positions: { count: 0, classes: [], others: null },
      exposure: { countries: [], abroadPct: null },
    });
  });

  it.each([
    [100_000, null, "—"],
    [90_000, -10_000, "−R$\u00a0100,00 em novembro (−10%)"],
    [10_000, 10_000, "+R$\u00a0100,00 em novembro"],
  ])("variação do mês de %d com %s", (invested, change, expected) => {
    expect(monthChangeLabel(invested, change, "novembro")).toBe(expected);
  });

  it("posições sem valor ficam fora do total e são avisadas", () => {
    const positions = [positionOf({ valueCents: 1_000 }), manualDepositOf({ valueCents: null })];
    const { positions: list } = overviewOf(positions, 1_000);
    expect(toPositionsScreen(list)).toMatchObject({
      total: { cents: 1_000 },
      unvaluedNote: "1 posição está sem valor e não entra no total.",
      byOrigin: [
        { label: "Open Finance", value: "1 posição · R$\u00a010,00" },
        { label: "Cadastro manual", value: "1 posição · R$\u00a00,00" },
      ],
    });
  });

  it("aviso de duplicidade nomeia o investimento quando é um só", () => {
    const pair = { manual: manualDepositOf(), openFinance: positionOf({ name: "CDB" }) };
    expect(toDuplicatesScreen({ data: [] })).toEqual({ note: null, pairs: [] });
    expect(toDuplicatesScreen({ data: [pair] }).note).toContain("CDB chegou pelo Open Finance");
    expect(toDuplicatesScreen({ data: [pair, pair] }).note).toContain("2 investimentos");
  });
});

describe("carteira no mundo", () => {
  it("ordena por valor e deixa a cripto sem país", () => {
    const { countries, abroadPct } = toExposure([
      usStockOf({ valueCents: 30_000 }),
      positionOf({ valueCents: 60_000 }),
      positionOf({ instrumentType: "crypto", symbol: "BTC", valueCents: 10_000 }),
    ]);
    expect(countries.map(({ code, name, sharePct }) => [code, name, sharePct])).toEqual([
      ["BR", "Brasil", 60],
      ["US", "Estados Unidos", 30],
      [null, "Sem país definido", 10],
    ]);
    expect(countries[2]?.detail).toBe("1 posição: cripto");
    expect(abroadPct).toBe(30);
  });
});

describe("rentabilidade", () => {
  const evolution: EvolutionResponse = {
    period: "all",
    from: "2025-12-01",
    to: "2026-01-20",
    returnPct: "-3",
    cdiPct: "1.05",
    points: [
      { date: "2025-12-10", valueCents: 1, returnPct: "0", cdiPct: "0" },
      { date: "2025-12-31", valueCents: 1, returnPct: "2", cdiPct: "0.9" },
      { date: "2026-01-20", valueCents: 1, returnPct: "-3", cdiPct: null },
    ],
  };

  it("fica com o último ponto do mês e leva o ano quando a série cruza anos", () => {
    expect(toPerformanceScreen(evolution)).toEqual({
      period: "all",
      title: "Rentabilidade desde o início",
      total: "−3%",
      totalDirection: "down",
      cdiLabel: "CDI no período: +1,1%",
      points: [
        {
          label: "dez/25",
          portfolio: { value: 2, formatted: "+2,0%" },
          cdi: { value: 0.9, formatted: "+0,9%" },
        },
        {
          label: "jan/26",
          portfolio: { value: -3, formatted: "−3,0%" },
          cdi: { value: null, formatted: "—" },
        },
      ],
    });
  });
});

describe("alocação", () => {
  const allocation = {
    profile: "moderate",
    investedCents: 100_000,
    unvaluedPositions: 2,
    items: [
      {
        assetClass: "fixed_income",
        label: "Renda fixa",
        valueCents: 40_000,
        currentPct: "40",
        targetPct: "60",
        differencePp: "-20",
        status: "below",
        message: null,
      },
      {
        assetClass: "equities",
        label: "Ações",
        valueCents: 60_000,
        currentPct: "60",
        targetPct: "40",
        differencePp: "20.04",
        status: "above",
        message: null,
      },
    ],
  } as unknown as AllocationResponse;
  const profile = {
    profile: "moderate",
    label: "Moderado",
    createdAt: "2026-11-01T02:00:00.000Z",
  } as InvestorProfile;

  it("diz quanto falta ou sobra em cada classe e qual é a maior diferença", () => {
    const view = toAllocationView(allocation, profile, 1);
    // 02:00 em UTC ainda é o dia anterior em São Paulo.
    expect(view.profile?.answeredLabel).toBe("31/10/2026");
    expect(view.assetCountLabel).toBe("1 ativo");
    expect(view.unvaluedNote).toBe("2 posições sem valor ficaram de fora da conta.");
    expect(
      view.classes.map(({ gapLabel, differenceLabel }) => [gapLabel, differenceLabel]),
    ).toEqual([
      ["faltam R$\u00a0200,00", "−20 p.p."],
      ["R$\u00a0200,00 acima", "+20 p.p."],
    ]);
    expect(view.offTarget).toMatchObject({
      count: 2,
      countLabel: "2 de 2",
      biggest: { label: "Ações", distanceLabel: "20 p.p. acima" },
    });
  });

  it("sem perfil, não há alvo", () => {
    const items = allocation.items.map((item) => ({
      ...item,
      targetPct: null,
      differencePp: null,
      status: null,
    }));
    const view = toAllocationView({ ...allocation, items }, null, 2);
    expect(view.profile).toBeNull();
    expect(view.offTarget).toMatchObject({ count: 0, biggest: null });
    expect(view.classes[0]).toMatchObject({ target: null, targetValue: null, gapLabel: null });
  });
});

describe("bens", () => {
  const car = {
    id: "b1",
    kind: "vehicle",
    name: "Carro",
    valueCents: 5_000_000,
    debtCents: 2_000_000,
    netCents: 3_000_000,
    valueDate: "2026-11-01",
  } as Belonging;

  it("financiado: quanto já é da pessoa e quanto pesa no patrimônio", () => {
    expect(toBelongingScreen(car, 12_000_000)).toMatchObject({
      caption: "Veículo · financiado",
      netWorthShareLabel: "25% do total",
      financing: { paidPct: 60, debt: { cents: 2_000_000 } },
    });
  });

  it("dívida maior que o valor não vira porcentagem negativa", () => {
    const underwater = { ...car, debtCents: 6_000_000, netCents: -1_000_000 };
    expect(toBelongingScreen(underwater, 100)).toMatchObject({
      netWorthShareLabel: "0% do total",
      financing: { paidPct: 0 },
    });
    expect(toBelongingScreen(car, 0).netWorthShareLabel).toBe("—");
  });

  it("prévia soma o bem e tira a dívida", () => {
    expect(toBelongingPreview({ valueCents: 5_000_000, debtCents: 2_000_000 }, 100)).toMatchObject({
      netWorthToday: { cents: 100 },
      netWorthAfter: { cents: 3_000_100 },
      addedLabel: "+R$\u00a050.000,00",
      net: { cents: 3_000_000 },
    });
    expect(toBelongingPreview({}, 100)).toMatchObject({
      netWorthAfter: { cents: 100 },
      addedLabel: "—",
      net: { cents: null },
    });
  });
});
