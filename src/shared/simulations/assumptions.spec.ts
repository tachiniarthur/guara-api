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

describe("premissas do simulador", () => {
  it("padrão: CDI e IPCA de 12 meses", () => {
    expect(resolveAssumptions(undefined, { cdi, ipca_12m: ipca })).toEqual({
      assumptions: { annualReturnPct: "13.65", annualInflationPct: "4.58" },
      missing: [],
      sources: { annualReturn: "cdi", annualInflation: "ipca_12m" },
    });
  });

  it("o que o usuário informa vale sobre o padrão, campo a campo", () => {
    expect(resolveAssumptions({ annualReturnPct: "10" }, { cdi, ipca_12m: ipca })).toEqual({
      assumptions: { annualReturnPct: "10", annualInflationPct: "4.58" },
      missing: [],
      sources: { annualReturn: "user", annualInflation: "ipca_12m" },
    });
  });

  it("sem taxa salva e sem valor do usuário, a premissa falta (não inventa)", () => {
    expect(resolveAssumptions({ annualInflationPct: "4" }, {})).toEqual({
      assumptions: null,
      missing: ["annualReturnPct"],
      sources: { annualReturn: "cdi", annualInflation: "user" },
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
