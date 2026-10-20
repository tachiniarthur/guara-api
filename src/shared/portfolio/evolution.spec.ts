import { portfolioEvolution } from "./evolution";

describe("portfolioEvolution", () => {
  it("aporte não conta como rentabilidade (por cotas)", () => {
    const points = portfolioEvolution(
      [
        { date: "2026-10-01", valueCents: 10000 },
        { date: "2026-10-02", valueCents: 11000 },
        { date: "2026-10-05", valueCents: 21000 },
      ],
      [{ date: "2026-10-05", amountCents: 10000 }],
      [
        { date: "2026-10-01", value: "1" },
        { date: "2026-10-02", value: "0.05" },
        { date: "2026-10-05", value: "0.05" },
      ],
    );
    expect(points).toEqual([
      { date: "2026-10-01", valueCents: 10000, returnPct: "0.00", cdiPct: "0.00" },
      { date: "2026-10-02", valueCents: 11000, returnPct: "10.00", cdiPct: "0.05" },
      { date: "2026-10-05", valueCents: 21000, returnPct: "10.00", cdiPct: "0.10" },
    ]);
  });

  it("resgate também não", () => {
    const points = portfolioEvolution(
      [
        { date: "2026-10-01", valueCents: 10000 },
        { date: "2026-10-02", valueCents: 5500 },
      ],
      [{ date: "2026-10-02", amountCents: -5000 }],
      null,
    );
    expect(points[1]).toEqual({
      date: "2026-10-02",
      valueCents: 5500,
      returnPct: "5.00",
      cdiPct: null,
    });
  });

  it("carteira zerada no ponto anterior não gera retorno nem divide por zero", () => {
    const points = portfolioEvolution(
      [
        { date: "2026-10-01", valueCents: 0 },
        { date: "2026-10-02", valueCents: 10000 },
        { date: "2026-10-03", valueCents: 10100 },
      ],
      [{ date: "2026-10-02", amountCents: 10000 }],
      null,
    );
    expect(points.map((p) => p.returnPct)).toEqual(["0.00", "0.00", "1.00"]);
  });

  it("sem pontos, lista vazia", () => {
    expect(portfolioEvolution([], [], null)).toEqual([]);
  });
});
