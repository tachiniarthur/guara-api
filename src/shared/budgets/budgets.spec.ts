import { bandsReached, budgetStatus, lastDayOfMonth, projectedSpend, usedPct } from "./budgets";

describe("tetos de gasto", () => {
  it("status pelas faixas de 80% e 100%", () => {
    expect(budgetStatus(79_999, 100_000)).toBe("ok");
    expect(budgetStatus(80_000, 100_000)).toBe("attention");
    expect(budgetStatus(99_999, 100_000)).toBe("attention");
    expect(budgetStatus(100_000, 100_000)).toBe("exceeded");
  });

  it("faixas alcançadas e parte usada", () => {
    expect(bandsReached(50_000, 100_000)).toEqual([]);
    expect(bandsReached(80_000, 100_000)).toEqual([80]);
    expect(bandsReached(150_000, 100_000)).toEqual([80, 100]);
    expect(usedPct(86_400, 100_000)).toBe("86.40");
    expect(usedPct(1, 3)).toBe("33.33");
  });

  it("projeção linear até o fim do mês; mês acabado é o próprio gasto", () => {
    expect(lastDayOfMonth("2026-02")).toBe("2026-02-28");
    expect(lastDayOfMonth("2026-10")).toBe("2026-10-31");
    expect(projectedSpend(31_000, "2026-10", "2026-10-10")).toBe(96_100);
    expect(projectedSpend(31_000, "2026-09", "2026-10-10")).toBe(31_000);
    expect(projectedSpend(31_000, "2026-10", "2026-10-31")).toBe(31_000);
  });
});
