import { type ReferenceRate, referenceRateView, resolveAssumptions } from "./assumptions";

const NOW = new Date("2026-10-22T12:00:00Z");
const cdi: ReferenceRate = {
  series: "cdi",
  valuePct: "13.650000",
  referenceDate: "2026-10-20",
  syncedAt: new Date("2026-10-22T09:00:00Z"),
};
const ipca: ReferenceRate = {
  series: "ipca_12m",
  valuePct: "4.580000",
  referenceDate: "2026-09-01",
  syncedAt: new Date("2026-10-19T09:00:00Z"),
};

const CONFIG = { shortHorizonMaxMonths: 60, longTermRealReturnPct: "4" };

describe("premissas do simulador", () => {
  it("prazo curto (até o limite): CDI e IPCA de 12 meses", () => {
    expect(resolveAssumptions(undefined, { cdi, ipca_12m: ipca }, 60, CONFIG)).toEqual({
      assumptions: { annualReturnPct: "13.65", annualInflationPct: "4.58" },
      missing: [],
      sources: { annualReturn: "cdi", annualInflation: "ipca_12m" },
      horizonMonths: 60,
    });
  });

  it("prazo longo: taxa real de longo prazo composta com a inflação padrão", () => {
    // (1,04 × 1,0458) − 1 = 8,7632%.
    expect(resolveAssumptions(undefined, { cdi, ipca_12m: ipca }, 61, CONFIG)).toEqual({
      assumptions: { annualReturnPct: "8.7632", annualInflationPct: "4.58" },
      missing: [],
      sources: { annualReturn: "long_term_real", annualInflation: "ipca_12m" },
      horizonMonths: 61,
    });
  });

  it("prazo longo usa a inflação do usuário, se ele informou", () => {
    const resolved = resolveAssumptions(
      { annualInflationPct: "3" },
      { cdi, ipca_12m: ipca },
      360,
      CONFIG,
    );
    // (1,04 × 1,03) − 1 = 7,12%.
    expect(resolved.assumptions).toEqual({ annualReturnPct: "7.12", annualInflationPct: "3" });
    expect(resolved.sources).toEqual({ annualReturn: "long_term_real", annualInflation: "user" });
  });

  it("o usuário sobrescreve a rentabilidade em qualquer prazo", () => {
    for (const months of [12, 360]) {
      const resolved = resolveAssumptions(
        { annualReturnPct: "10" },
        { cdi, ipca_12m: ipca },
        months,
        CONFIG,
      );
      expect(resolved.assumptions).toEqual({ annualReturnPct: "10", annualInflationPct: "4.58" });
      expect(resolved.sources.annualReturn).toBe("user");
    }
  });

  it("sem taxa padrão: aponta o que falta, sem inventar", () => {
    expect(resolveAssumptions({ annualInflationPct: "4" }, {}, 12, CONFIG)).toEqual({
      assumptions: null,
      missing: ["annualReturnPct"],
      sources: { annualReturn: "cdi", annualInflation: "user" },
      horizonMonths: 12,
    });
    // No prazo longo, a rentabilidade sai da inflação: sem IPCA, só a inflação falta.
    expect(resolveAssumptions(undefined, { cdi }, 120, CONFIG)).toMatchObject({
      assumptions: null,
      missing: ["annualInflationPct"],
    });
    // Sem CDI, o prazo longo não precisa dele.
    expect(resolveAssumptions(undefined, { ipca_12m: ipca }, 120, CONFIG).assumptions).toEqual({
      annualReturnPct: "8.7632",
      annualInflationPct: "4.58",
    });
  });

  it("taxa salva com a data dela e aviso quando a sincronização está velha", () => {
    expect(referenceRateView(cdi, NOW)).toEqual({
      pct: "13.65",
      referenceDate: "2026-10-20",
      syncedAt: "2026-10-22T09:00:00.000Z",
      stale: false,
    });
    expect(referenceRateView(ipca, NOW).stale).toBe(true);
    expect(referenceRateView(undefined, NOW)).toEqual({
      pct: null,
      referenceDate: null,
      syncedAt: null,
      stale: null,
    });
  });
});
