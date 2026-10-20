import { periodPerformance } from "./performance";

const prices = [
  { date: "2026-07-17", price: "50" },
  { date: "2026-07-20", price: "51" },
  { date: "2026-08-20", price: "52" },
  { date: "2026-09-21", price: "54" },
  { date: "2026-10-19", price: "55" },
];
const cdi = [
  { date: "2026-07-20", value: "0.05" },
  { date: "2026-09-21", value: "0.05" },
  { date: "2026-10-19", value: "0.05" },
];

describe("periodPerformance", () => {
  it("usa como base o último pregão até o início da janela", () => {
    const result = periodPerformance(prices, cdi, "2026-08-25")!;
    expect(result.from).toBe("2026-08-20");
    expect(result.to).toBe("2026-10-19");
    expect(result.return.toFixed(6)).toBe("0.057692"); // 55 / 52 − 1
    // CDI só depois da base: 2 dias de 0,05%.
    expect(result.cdi!.toFixed(8)).toBe("0.00100025");
    expect(result.volatility).not.toBeNull();
    expect(result.sharpe).not.toBeNull();
  });

  it("aceita o primeiro ponto como base se estiver a até 7 dias do início", () => {
    expect(periodPerformance(prices, cdi, "2026-07-12")!.from).toBe("2026-07-17");
    expect(periodPerformance(prices, cdi, "2026-07-01")).toBeNull();
  });

  it("sem CDI, retorno sai e Sharpe fica null", () => {
    const result = periodPerformance(prices, null, "2026-07-17")!;
    expect(result.return.toFixed(2)).toBe("0.10");
    expect(result.cdi).toBeNull();
    expect(result.sharpe).toBeNull();
  });

  it("sem anualizar (cripto), volatilidade e Sharpe ficam null", () => {
    const result = periodPerformance(prices, cdi, "2026-07-17", { annualize: false })!;
    expect(result.volatility).toBeNull();
    expect(result.sharpe).toBeNull();
    expect(result.cdi).not.toBeNull();
  });

  it("série curta demais devolve null", () => {
    expect(periodPerformance(prices.slice(-1), cdi, "2026-10-01")).toBeNull();
    expect(periodPerformance(prices, cdi, "2026-10-19")).toBeNull();
  });
});
