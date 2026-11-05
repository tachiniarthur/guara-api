import { generateDemoPortfolio } from "./demo-data.generator";

describe("generateDemoPortfolio", () => {
  const today = "2026-11-05";
  const data = generateDemoPortfolio(today);

  it("é determinístico para a mesma data", () => {
    expect(generateDemoPortfolio(today)).toEqual(data);
  });

  it("custo de cada posição = soma dos aportes; ticker leva quantidade em cada aporte", () => {
    for (const position of data.positions) {
      const sum = position.movements.reduce((total, item) => total + item.amountCents, 0);
      expect(position.costCents).toBe(sum);
      expect(position.movements.every((item) => item.occurredOn <= today)).toBe(true);
      if (position.symbol) {
        const quantity = position.movements.reduce(
          (total, item) => total + Number(item.quantity),
          0,
        );
        expect(String(quantity)).toBe(position.quantity);
      } else {
        expect(position.movements.every((item) => item.quantity === null)).toBe(true);
        expect(position.quantity).toBe("1");
      }
    }
  });

  it("todo ticker de posição e de alerta está no catálogo", () => {
    const catalog = new Set(data.catalog.map((entry) => entry.symbol));
    for (const position of data.positions.filter((item) => item.symbol)) {
      expect(catalog.has(position.symbol!)).toBe(true);
    }
    for (const alert of data.priceAlerts) expect(catalog.has(alert.symbol)).toBe(true);
  });

  it("um ano de fotos até ontem, com total = investido + bens líquidos", () => {
    expect(data.snapshots).toHaveLength(365);
    expect(data.snapshots.at(-1)!.snapshotDate).toBe("2026-11-04");
    for (const snapshot of data.snapshots) {
      expect(snapshot.totalCents).toBe(snapshot.investedValueCents + snapshot.belongingsNetCents);
      expect(Number.isInteger(snapshot.investedValueCents)).toBe(true);
    }
    // A última foto fica perto do valor de hoje das posições.
    const value = data.positions.reduce((total, item) => total + item.manualValueCents, 0);
    const last = data.snapshots.at(-1)!.investedValueCents;
    expect(Math.abs(last - value) / value).toBeLessThan(0.02);
  });

  it("metas por posições apontam para posições que existem; alvos de alerta não nascem atingidos", () => {
    const keys = new Set(data.positions.map((item) => item.key));
    for (const goal of data.goals) {
      if (goal.progress.source === "positions") {
        for (const key of goal.progress.positions) expect(keys.has(key)).toBe(true);
      }
    }
    for (const alert of data.priceAlerts) {
      expect(alert.direction === "buy" ? alert.factor < 1 : alert.factor > 1).toBe(true);
    }
  });
});
