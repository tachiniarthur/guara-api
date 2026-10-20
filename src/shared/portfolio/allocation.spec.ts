import { compareAllocation, previewWarnings } from "./allocation";

const target = {
  fixed_income: "60.00",
  equities: "30.00",
  real_estate: "10.00",
  alternatives: "0.00",
};

describe("allocation", () => {
  it("compara por classe com texto neutro", () => {
    const items = compareAllocation(
      { fixed_income: 5000, equities: 4000, real_estate: 1000, alternatives: 0 },
      target,
    );
    expect(items).toEqual([
      expect.objectContaining({
        assetClass: "fixed_income",
        currentPct: "50.00",
        targetPct: "60.00",
        differencePp: "-10.00",
        status: "below",
        message: "Renda fixa está 10,0 p.p. abaixo do alvo do seu perfil.",
      }),
      expect.objectContaining({
        assetClass: "equities",
        differencePp: "10.00",
        status: "above",
        message: "Renda variável está 10,0 p.p. acima do alvo do seu perfil.",
      }),
      expect.objectContaining({ assetClass: "real_estate", status: "aligned" }),
      expect.objectContaining({ assetClass: "alternatives", status: "aligned" }),
    ]);
    for (const item of items) {
      expect(item.message).not.toMatch(/compr|vend|recomend/i);
    }
  });

  it("sem perfil: só a alocação atual", () => {
    const [first] = compareAllocation(
      { fixed_income: 1, equities: 0, real_estate: 0, alternatives: 0 },
      null,
    );
    expect(first).toMatchObject({
      currentPct: "100.00",
      targetPct: null,
      status: null,
      message: null,
    });
  });

  it("carteira vazia: 0% e sem status", () => {
    const items = compareAllocation(
      { fixed_income: 0, equities: 0, real_estate: 0, alternatives: 0 },
      target,
    );
    expect(items[0]).toMatchObject({ currentPct: "0.00", differencePp: "-60.00", status: null });
  });

  it("a prévia avisa quando a posição nova afasta a classe do alvo", () => {
    const before = compareAllocation(
      { fixed_income: 6000, equities: 3000, real_estate: 1000, alternatives: 0 },
      target,
    );
    const after = compareAllocation(
      { fixed_income: 6000, equities: 8000, real_estate: 1000, alternatives: 0 },
      target,
    );
    const warnings = previewWarnings(before, after);
    expect(warnings.map((w) => w.assetClass)).toEqual(["fixed_income", "equities"]);
    expect(warnings[1]!.message).toBe(
      "Com esta posição, Renda variável passa a 53,3% da carteira, 23,3 p.p. acima do alvo do seu perfil (30,0%).",
    );
  });

  it("a prévia não avisa quando a posição aproxima do alvo", () => {
    const before = compareAllocation(
      { fixed_income: 2000, equities: 8000, real_estate: 0, alternatives: 0 },
      target,
    );
    const after = compareAllocation(
      { fixed_income: 8000, equities: 8000, real_estate: 0, alternatives: 0 },
      target,
    );
    expect(previewWarnings(before, after).map((w) => w.assetClass)).toEqual([]);
  });
});
