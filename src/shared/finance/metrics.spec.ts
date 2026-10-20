import {
  Decimal,
  dec,
  percentToFraction,
  reaisToCents,
  roundToCents,
  toPercentString,
} from "./decimal";
import {
  accumulateDailyRates,
  annualizeReturn,
  annualizedVolatility,
  dailyReturns,
  periodReturn,
  sharpeRatio,
} from "./metrics";

describe("decimal", () => {
  it("converte reais em centavos sem erro de float", () => {
    expect(reaisToCents(59.3)).toBe(5930);
    expect(reaisToCents(0.1 + 0.2)).toBe(30); // 0.30000000000000004 → 30
    expect(reaisToCents("1.005")).toBe(100); // meio para o par
    expect(reaisToCents("1.015")).toBe(102);
    expect(reaisToCents(null)).toBeNull();
    expect(reaisToCents(Number.NaN)).toBeNull();
  });

  it("arredonda só no fim e formata porcentagem", () => {
    expect(roundToCents(dec("10.125"))).toBe(1012);
    expect(toPercentString(dec("0.123456"))).toBe("12.35");
    expect(toPercentString(dec("-0.005"), 1)).toBe("-0.5");
    expect(percentToFraction("13.65").toString()).toBe("0.1365");
  });
});

describe("métricas", () => {
  it("retorno do período e retornos diários", () => {
    expect(periodReturn(100, 110)!.toString()).toBe("0.1");
    expect(periodReturn(0, 110)).toBeNull();
    expect(dailyReturns([100, 110, 99]).map(String)).toEqual(["0.1", "-0.1"]);
  });

  it("volatilidade anualizada com desvio amostral", () => {
    // retornos 0.1 e -0.1: média 0, variância amostral 0.02, σ = 0.141421..., × √252
    const vol = annualizedVolatility([100, 110, 99])!;
    expect(vol.toDecimalPlaces(6).toString()).toBe(
      new Decimal("0.02").sqrt().times(new Decimal(252).sqrt()).toDecimalPlaces(6).toString(),
    );
    expect(annualizedVolatility([100, 110])).toBeNull();
    expect(annualizedVolatility([100, 100, 100])!.isZero()).toBe(true);
  });

  it("acumula taxas diárias do CDI", () => {
    // 2 dias de 0,05%: 1,0005² − 1 = 0,00100025
    expect(accumulateDailyRates(["0.05", "0.05"]).toString()).toBe("0.00100025");
    expect(accumulateDailyRates([]).toString()).toBe("0");
  });

  it("anualiza com 252 pregões", () => {
    expect(annualizeReturn("0.1", 252)!.toDecimalPlaces(10).toString()).toBe("0.1");
    // 126 pregões a 10% equivalem a 21% ao ano
    expect(annualizeReturn("0.1", 126)!.toDecimalPlaces(10).toString()).toBe("0.21");
    expect(annualizeReturn("-1", 252)).toBeNull();
  });

  it("Sharpe usa retornos anualizados e devolve null sem volatilidade", () => {
    const sharpe = sharpeRatio({
      assetReturn: "0.2",
      riskFreeReturn: "0.1",
      tradingDays: 252,
      annualizedVolatility: "0.25",
    })!;
    expect(sharpe.toDecimalPlaces(10).toString()).toBe("0.4");
    expect(
      sharpeRatio({
        assetReturn: "0.2",
        riskFreeReturn: "0.1",
        tradingDays: 252,
        annualizedVolatility: "0",
      }),
    ).toBeNull();
    expect(
      sharpeRatio({
        assetReturn: "0.2",
        riskFreeReturn: "0.1",
        tradingDays: 252,
        annualizedVolatility: null,
      }),
    ).toBeNull();
  });
});
