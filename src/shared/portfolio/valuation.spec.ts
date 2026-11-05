import {
  MAX_AMOUNT_CENTS,
  costOf,
  exceedsAmountLimit,
  isManualValueStale,
  type PositionForValuation,
  valuePortfolio,
} from "./valuation";

const position = (overrides: Partial<PositionForValuation>): PositionForValuation => ({
  id: "p",
  assetClass: "equities",
  quantity: "10",
  averagePriceCents: 3000,
  symbol: null,
  manualValueCents: null,
  manualValueDate: null,
  country: "BR",
  ...overrides,
});

describe("valuation", () => {
  it("sem cotação, usa o valor informado pela instituição antes do valor manual", () => {
    const result = valuePortfolio(
      [
        position({
          id: "cdb",
          assetClass: "fixed_income",
          quantity: "1",
          averagePriceCents: 100000,
          marketValueCents: 112345,
          marketValueOn: "2026-11-04",
          manualValueCents: 110000,
          manualValueDate: "2026-10-01",
        }),
      ],
      new Map(),
    );
    expect(result.positions[0]).toMatchObject({
      valueCents: 112345,
      valuationSource: "institution",
      valuedOn: "2026-11-04",
    });
  });

  it("custo é quantidade × preço médio, arredondado para centavos", () => {
    expect(costOf({ quantity: "0.33333333", averagePriceCents: 100 })).toBe(33);
    expect(costOf({ quantity: "2.5", averagePriceCents: 1999 })).toBe(4998);
  });

  it("usa a cotação para ticker, o valor informado sem cotação e null sem nenhum dos dois", () => {
    const result = valuePortfolio(
      [
        position({ id: "petr", symbol: "PETR4" }),
        position({
          id: "cdb",
          assetClass: "fixed_income",
          quantity: "1",
          averagePriceCents: 100000,
          manualValueCents: 110000,
          manualValueDate: "2026-10-01",
        }),
        position({ id: "vale", symbol: "VALE3" }),
      ],
      new Map([
        ["PETR4", { priceCents: 4000, quotedOn: "2026-10-20" }],
        ["VALE3", { priceCents: null, quotedOn: null }],
      ]),
    );
    const byId = new Map(result.positions.map((p) => [p.id, p]));
    expect(byId.get("petr")).toMatchObject({
      valueCents: 40000,
      valuationSource: "quote",
      valuedOn: "2026-10-20",
      gainCents: 10000,
      returnPct: "33.33",
      portfolioPct: "26.67",
    });
    expect(byId.get("cdb")).toMatchObject({
      valueCents: 110000,
      valuationSource: "manual",
      valuedOn: "2026-10-01",
      returnPct: "10.00",
    });
    expect(byId.get("vale")).toMatchObject({
      valueCents: null,
      gainCents: null,
      returnPct: null,
      portfolioPct: null,
    });
    expect(result).toMatchObject({
      valueCents: 150000,
      costCents: 160000,
      valuedCostCents: 130000,
      gainCents: 20000,
      returnPct: "15.38",
      unvaluedPositions: 1,
    });
    expect(result.byClass).toEqual([
      { assetClass: "fixed_income", valueCents: 110000, pct: "73.33" },
      { assetClass: "equities", valueCents: 40000, pct: "26.67" },
      { assetClass: "real_estate", valueCents: 0, pct: "0.00" },
      { assetClass: "alternatives", valueCents: 0, pct: "0.00" },
    ]);
  });

  it("cai no valor informado quando o ticker está sem cotação", () => {
    const result = valuePortfolio(
      [position({ symbol: "XPTO3", manualValueCents: 500, manualValueDate: "2026-09-01" })],
      new Map([["XPTO3", null]]),
    );
    expect(result.positions[0]).toMatchObject({ valueCents: 500, valuationSource: "manual" });
  });

  it("agrupa por país: Brasil, exterior e sem país", () => {
    const result = valuePortfolio(
      [
        position({ id: "a", manualValueCents: 100, manualValueDate: "2026-10-01" }),
        position({ id: "b", country: "US", manualValueCents: 300, manualValueDate: "2026-10-01" }),
        position({ id: "c", country: null, manualValueCents: 100, manualValueDate: "2026-10-01" }),
      ],
      new Map(),
    );
    expect(result.byCountry).toEqual([
      { group: "brazil", valueCents: 100, pct: "20.00" },
      { group: "abroad", valueCents: 300, pct: "60.00" },
      { group: "unknown", valueCents: 100, pct: "20.00" },
    ]);
  });

  it("carteira vazia não divide por zero", () => {
    const result = valuePortfolio([], new Map());
    expect(result).toMatchObject({ valueCents: 0, returnPct: null, unvaluedPositions: 0 });
    expect(result.byClass.every((c) => c.pct === null)).toBe(true);
  });

  it("valor informado antigo", () => {
    expect(isManualValueStale("2026-09-19", "2026-10-20")).toBe(true);
    expect(isManualValueStale("2026-09-20", "2026-10-20")).toBe(false);
    expect(isManualValueStale(null, "2026-10-20")).toBe(false);
  });

  it("teto por posição: custo, preço médio e valor informado", () => {
    const base = { quantity: "1", averagePriceCents: MAX_AMOUNT_CENTS, manualValueCents: null };
    expect(exceedsAmountLimit(base)).toBe(false);
    expect(exceedsAmountLimit({ ...base, averagePriceCents: MAX_AMOUNT_CENTS + 1 })).toBe(true);
    expect(exceedsAmountLimit({ ...base, quantity: "1.00000001" })).toBe(true);
    expect(
      exceedsAmountLimit({ ...base, averagePriceCents: 1, manualValueCents: MAX_AMOUNT_CENTS + 1 }),
    ).toBe(true);
    expect(
      exceedsAmountLimit({
        quantity: "999999999999",
        averagePriceCents: 10,
        manualValueCents: null,
      }),
    ).toBe(false);
  });
});
