import {
  ANNUAL_DISCOUNT_PERCENT,
  AVAILABLE_PLANS,
  PLANS,
  annualFromMonthly,
  planPricing,
  activeSpecialists,
  blockedMonthReason,
  historyStartMonth,
} from "./catalog";

describe("catálogo de planos", () => {
  it("Básico, Plus e Pro à venda, do mais barato ao mais caro; Private fora do lançamento", () => {
    expect(AVAILABLE_PLANS.map((plan) => [plan.name, plan.monthlyPriceCents])).toEqual([
      ["Básico", 1790],
      ["Plus", 4390],
      ["Pro", 7690],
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
    expect(pick("plus")).toEqual([4, 40, 6, 6, 12]);
    expect(pick("pro")).toEqual([6, 70, null, null, null]);
    expect(PLANS.private.limits.bankConnections).toBe(10);
    // Exportação e metas só a partir do Plus.
    expect(PLANS.basic.limits).toMatchObject({ exports: false, goals: false, assetPage: false });
    expect(PLANS.plus.limits).toMatchObject({ exports: true, goals: true, assetPage: true });
  });

  it("anual = mensal × 12 × 0,90, guardado explícito e em centavos inteiros", () => {
    for (const plan of AVAILABLE_PLANS) {
      expect(Number.isInteger(plan.annualPriceCents)).toBe(true);
      expect(plan.annualPriceCents).toBe(annualFromMonthly(plan.monthlyPriceCents!));
      // A regra sem float: mensal × 12 × 90 é divisível por 100 nos preços do catálogo.
      expect((plan.monthlyPriceCents! * 12 * 90) % 100).toBe(0);
    }
    expect(ANNUAL_DISCOUNT_PERCENT).toBe(10);
  });

  it("anual por mês e economia da tabela de 28/10/2026", () => {
    expect(
      AVAILABLE_PLANS.map((plan) => {
        const pricing = planPricing(plan)!;
        return [
          pricing.monthly.priceCents,
          pricing.annual.totalCents,
          pricing.annual.perMonthCents,
          pricing.annual.savingsCents,
        ];
      }),
    ).toEqual([
      [1790, 19332, 1611, 2148],
      [4390, 47412, 3951, 5268],
      [7690, 83052, 6921, 9228],
    ]);
    expect(planPricing(PLANS.private)).toBeNull();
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
