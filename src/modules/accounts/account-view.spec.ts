import { creditUsage } from "./account-view";

describe("creditUsage", () => {
  it("disponível = limite − fatura, e a parte usada", () => {
    expect(creditUsage(500_000, 125_000)).toEqual({
      availableCreditCents: 375_000,
      creditUsedPct: "25.00",
    });
  });

  it("fatura acima do limite: disponível negativo", () => {
    expect(creditUsage(100_000, 120_000)).toEqual({
      availableCreditCents: -20_000,
      creditUsedPct: "120.00",
    });
  });

  it("sem limite ou sem fatura: null; limite zero não divide", () => {
    expect(creditUsage(null, 1_000)).toEqual({ availableCreditCents: null, creditUsedPct: null });
    expect(creditUsage(1_000, null)).toEqual({ availableCreditCents: null, creditUsedPct: null });
    expect(creditUsage(0, 0)).toEqual({ availableCreditCents: 0, creditUsedPct: null });
  });
});
