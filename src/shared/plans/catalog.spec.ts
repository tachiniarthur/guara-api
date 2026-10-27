import {
  AVAILABLE_PLANS,
  PLANS,
  activeSpecialists,
  blockedMonthReason,
  historyStartMonth,
} from "./catalog";

describe("catálogo de planos", () => {
  it("Básico, Plus e Pro à venda, do mais barato ao mais caro; Private fora do lançamento", () => {
    expect(AVAILABLE_PLANS.map((plan) => [plan.name, plan.monthlyPriceCents])).toEqual([
      ["Básico", 1590],
      ["Plus", 3990],
      ["Pro", 6990],
    ]);
    expect(PLANS.private).toMatchObject({ available: false, monthlyPriceCents: null });
  });

  it("limites da tabela de 27/10/2026", () => {
    const pick = (id: keyof typeof PLANS) => {
      const { bankConnections, aiQuestionsPerMonth, budgets, priceAlerts, historyMonths } =
        PLANS[id].limits;
      return [bankConnections, aiQuestionsPerMonth, budgets, priceAlerts, historyMonths];
    };
    expect(pick("basic")).toEqual([1, 20, 2, 2, 3]);
    expect(pick("plus")).toEqual([4, 40, 4, 4, 12]);
    expect(pick("pro")).toEqual([6, 70, null, null, null]);
    expect(PLANS.private.limits.bankConnections).toBe(10);
    // Exportação e metas só a partir do Plus.
    expect(PLANS.basic.limits).toMatchObject({ exports: false, goals: false, assetPage: false });
    expect(PLANS.plus.limits).toMatchObject({ exports: true, goals: true, assetPage: true });
  });

  it("histórico conta o mês atual", () => {
    expect(historyStartMonth(PLANS.basic.limits, "2026-10")).toBe("2026-08");
    expect(historyStartMonth(PLANS.plus.limits, "2026-02")).toBe("2025-03");
    expect(historyStartMonth(PLANS.pro.limits, "2026-10")).toBeNull();
  });

  it("Básico: relatório só do mês atual; Plus: 12 meses; Pro: tudo", () => {
    expect(blockedMonthReason(PLANS.basic.limits, "2026-10", "2026-10")).toBeNull();
    expect(blockedMonthReason(PLANS.basic.limits, "2026-09", "2026-10")).toBe("reports");
    expect(blockedMonthReason(PLANS.plus.limits, "2025-11", "2026-10")).toBeNull();
    expect(blockedMonthReason(PLANS.plus.limits, "2025-10", "2026-10")).toBe("history");
    expect(blockedMonthReason(PLANS.pro.limits, "2019-01", "2026-10")).toBeNull();
    // Mês futuro não é bloqueado pelo plano (vem vazio).
    expect(blockedMonthReason(PLANS.basic.limits, "2026-11", "2026-10")).toBeNull();
  });

  it("assistentes (a Capivara conta): os primeiros escolhidos até o limite; sem limite, todos", () => {
    expect(activeSpecialists(PLANS.basic.limits, ["onca", "pacu", "tamandua"])).toEqual([
      "onca",
      "pacu",
    ]);
    expect(activeSpecialists(PLANS.basic.limits, ["capivara", "onca", "onca"])).toEqual([
      "capivara",
      "onca",
    ]);
    expect(activeSpecialists(PLANS.pro.limits, [])).toHaveLength(6);
  });
});
