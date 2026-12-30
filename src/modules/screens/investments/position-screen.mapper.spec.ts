import type { AssetDetailResponse, HistoryResponse } from "@/shared/schemas";
import { rateLabel, toPositionDetails } from "./position-details.mapper";
import { toPositionHistory, toPositionMarket } from "./position-market.mapper";
import { toPositionScreen } from "./position-screen.mapper";
import { manualDepositOf, positionOf, usStockOf } from "./testing";

const market = {
  asset: { symbol: "PETR4", longName: "Petróleo Brasileiro", sector: "Energia" },
  quote: {
    priceCents: 3_800,
    changePercent: "-1.25",
    dayLowCents: 3_750,
    dayHighCents: 3_900,
    week52LowCents: 3_000,
    week52HighCents: 4_000,
    quotedAt: "2026-11-16T20:07:00.000Z",
  },
  performance: [
    { period: "1y", returnPct: "12.5", cdiPct: "10", volatilityPct: "28.4", sharpe: "0.5" },
  ],
  fundamentals: null,
  dividends: {
    totalPerShare: "1.5",
    dividendYieldPct: "3.9",
    last12Months: [
      { label: "JCP", ratePerShare: "0.4716", lastDatePrior: "2026-08-10", paymentDate: null },
    ],
  },
  corporateEvents: null,
  dataPlanLimits: ["fundamentals", "long_history"],
} as unknown as AssetDetailResponse;

describe("página da posição", () => {
  it("ativo da B3: valores prontos e formulário sem zeros sobrando", () => {
    expect(toPositionScreen(positionOf())).toMatchObject({
      name: "PETR4",
      description: "PETROBRAS PN",
      isManual: false,
      hasMarketPage: true,
      exchangeLabel: null,
      quantity: "100,5",
      averagePrice: "R$\u00a030,00",
      price: "R$\u00a038,00",
      gain: { formatted: "+R$\u00a0804,00", direction: "up" },
      returnRate: { formatted: "26,7%", direction: "up" },
      valuedLabel: "Cotação de 16/11",
      form: { quantity: "100.5", currency: "BRL" },
    });
  });

  it("ativo dos EUA: valores em dólar, sem página de mercado", () => {
    expect(toPositionScreen(usStockOf())).toMatchObject({
      hasTicker: true,
      hasMarketPage: false,
      averagePrice: "US$\u00a0180,50 (R$\u00a01.000,00)",
      price: "US$\u00a0230,10",
      originalValue: "US$\u00a02.301,00",
    });
  });

  it("sem ticker e sem valor: nada de ganho inventado", () => {
    const position = manualDepositOf({ valueCents: null, gainCents: null, returnPct: null });
    expect(toPositionScreen(position)).toMatchObject({
      isManual: true,
      hasTicker: false,
      hasMarketPage: false,
      quantity: null,
      averagePrice: null,
      averagePriceBrl: null,
      price: null,
      gain: { formatted: "—", direction: null },
      returnRate: { formatted: "—", direction: null },
      valuedLabel: "Sem valor",
    });
  });
});

describe("mercado da posição", () => {
  it("cotação, faixa do ano, desempenho e proventos", () => {
    expect(toPositionMarket(market)).toMatchObject({
      sector: "Energia",
      dayChange: { formatted: "1,3%", direction: "down" },
      quotedLabel: "16/11 às 17:07",
      week52: { positionPct: 80 },
      performance: [
        {
          period: "12 meses",
          returnRate: "+12,5%",
          cdi: "+10%",
          volatility: "28,4%",
          sharpe: "0,50",
        },
      ],
      balanceSheet: null,
      dividends: {
        countLabel: "1 pagamento",
        perShare: "R$\u00a01,50",
        items: [{ value: "R$\u00a00,4716", detail: "data com 10/08/2026 · pagamento —" }],
      },
      coverageNote:
        "A fonte de dados não cobre dados do balanço e histórico longo deste ativo no plano atual dela.",
    });
  });

  it("faixa do ano parada fica no meio, e a cotação fora dela não sai da barra", () => {
    const withRange = (week52LowCents: number, week52HighCents: number) =>
      toPositionMarket({ ...market, quote: { ...market.quote, week52LowCents, week52HighCents } })
        .week52?.positionPct;
    expect(withRange(3_800, 3_800)).toBe(50);
    expect(withRange(3_900, 4_000)).toBe(0);
    expect(withRange(3_000, 3_700)).toBe(100);
  });
});

describe("histórico da posição", () => {
  const history: HistoryResponse = {
    symbol: "PETR4",
    range: "3mo",
    requestedRange: "1y",
    limitedByPlan: true,
    points: [
      { date: "2026-09-01", closeCents: 3_000 },
      { date: "2026-10-01", closeCents: null },
      { date: "2026-11-01", closeCents: 3_600 },
    ],
  };

  it("ignora dia sem fechamento e resume o período", () => {
    expect(toPositionHistory(history, market.performance)).toEqual({
      range: "1y",
      description: "Fechamento de PETR4 em 1 ano: de R$\u00a030,00 para R$\u00a036,00",
      points: [
        { label: "01/09", closeCents: 3_000 },
        { label: "01/11", closeCents: 3_600 },
      ],
      limitNote: "A fonte de dados só cobre 3 meses.",
      stats: {
        change: { value: 20, formatted: "+20%", direction: "up" },
        cdiLabel: "CDI +10%",
        highest: { cents: 3_600, formatted: "R$\u00a036,00" },
        lowest: { cents: 3_000, formatted: "R$\u00a030,00" },
      },
    });
  });

  it("com um fechamento só, não há resumo", () => {
    const single = { ...history, points: history.points.slice(0, 1) };
    expect(toPositionHistory(single, []).stats).toBeNull();
  });
});

describe("fichas da posição", () => {
  it("sem mercado, só os campos da posição", () => {
    const details = toPositionDetails(manualDepositOf({ ratePct: "110", rateIndex: "cdi" }), {
      status: "not_applicable",
      market: null,
    });
    const labels = details.sections.flatMap(({ items }) => items.map(({ label }) => label));
    expect(labels).not.toContain("Quantidade");
    expect(labels).not.toContain("Cotação");
    expect(details.sections.flatMap(({ items }) => items)).toContainEqual({
      label: "Taxa",
      value: "110% do CDI",
    });
  });

  it("o motivo de faltar o mercado aparece na nota", () => {
    const { sourceNote } = toPositionDetails(positionOf(), { status: "plan_limit", market: null });
    expect(sourceNote).toContain("outro plano");
  });

  it.each([
    [{ ratePct: "110", rateIndex: "cdi", fixedAnnualRatePct: null }, "110% do CDI"],
    [{ ratePct: "100", rateIndex: "cdi", fixedAnnualRatePct: "1.5" }, "100% do CDI + 1,5% a.a."],
    [{ ratePct: "100", rateIndex: "ipca", fixedAnnualRatePct: "6.2" }, "IPCA + 6,2% a.a."],
    [{ ratePct: null, rateIndex: "prefixed", fixedAnnualRatePct: "12.5" }, "12,5% a.a."],
    [{ ratePct: "12.5", rateIndex: "prefixed", fixedAnnualRatePct: null }, "12,5% a.a."],
    [{ ratePct: null, rateIndex: null, fixedAnnualRatePct: null }, null],
  ] as const)("taxa %j", (position, expected) => {
    expect(rateLabel(position)).toBe(expected);
  });
});
