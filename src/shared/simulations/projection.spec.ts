import type { Decimal } from "../finance";
import { dec } from "../finance";
import { MAX_AMOUNT_CENTS } from "../portfolio";
import {
  MAX_SIMULATION_MONTHS,
  SimulationRangeError,
  annualRealReturnPct,
  annuityPresentFactor,
  monthlyRates,
  monthsToReach,
  project,
  requiredMonthlyContribution,
} from "./projection";

const rates = (annualReturnPct: string, annualInflationPct: string) =>
  monthlyRates({ annualReturnPct, annualInflationPct });

/**
 * Conferência independente, em valor nominal e mês a mês: o saldo rende a taxa nominal e o
 * aporte do mês k é o de hoje corrigido pela inflação de k meses.
 */
function nominalLoop(input: {
  initialCents: number;
  monthlyContributionCents: number;
  months: number;
  annualReturnPct: string;
  annualInflationPct: string;
}): Decimal {
  const { nominal, inflation } = rates(input.annualReturnPct, input.annualInflationPct);
  let balance = dec(input.initialCents);
  let contribution = dec(input.monthlyContributionCents);
  for (let month = 1; month <= input.months; month += 1) {
    contribution = contribution.times(inflation.plus(1));
    balance = balance.times(nominal.plus(1)).plus(contribution);
  }
  return balance;
}

describe("simulador: base", () => {
  it("taxa anual vira mensal composta e a real desconta a inflação", () => {
    const r = rates("12", "4");
    expect(r.nominal.plus(1).pow(12).minus(1).toDecimalPlaces(10).toString()).toBe("0.12");
    expect(r.inflation.plus(1).pow(12).minus(1).toDecimalPlaces(10).toString()).toBe("0.04");
    expect(annualRealReturnPct({ annualReturnPct: "12", annualInflationPct: "4" })).toBe("7.69");
    expect(() => rates("-100", "4")).toThrow(RangeError);
  });

  it("a projeção bate com a conta nominal mês a mês", () => {
    const input = {
      initialCents: 1_000_000,
      monthlyContributionCents: 100_000,
      months: 120,
      annualReturnPct: "13.65",
      annualInflationPct: "4.58",
    };
    const result = project({ ...input, rates: rates("13.65", "4.58") });
    const expected = nominalLoop(input).toDecimalPlaces(0).toNumber();
    expect(Math.abs(result.finalNominalCents - expected)).toBeLessThanOrEqual(1);
    // Em valores de hoje, o mesmo saldo descontado pela inflação dos 120 meses.
    expect(result.finalTodayCents).toBeLessThan(result.finalNominalCents);
    expect(result.contributedTodayCents).toBe(1_000_000 + 120 * 100_000);
    expect(result.contributedNominalCents).toBeGreaterThan(result.contributedTodayCents);
    expect(result.earningsTodayCents).toBe(result.finalTodayCents - result.contributedTodayCents);
    expect(result.points.map((p) => p.month)).toEqual([
      0, 12, 24, 36, 48, 60, 72, 84, 96, 108, 120,
    ]);
    expect(result.points[0]).toEqual({
      month: 0,
      nominalCents: 1_000_000,
      todayCents: 1_000_000,
      contributedTodayCents: 1_000_000,
    });
    expect(result.points.at(-1)!.nominalCents).toBe(result.finalNominalCents);
  });

  it("pontos a cada 12 meses e no último mês quebrado", () => {
    const result = project({
      initialCents: 0,
      monthlyContributionCents: 1000,
      months: 30,
      rates: rates("10", "4"),
    });
    expect(result.points.map((p) => p.month)).toEqual([0, 12, 24, 30]);
  });

  describe("prazo zero", () => {
    it("projeção é o próprio valor inicial", () => {
      const result = project({
        initialCents: 500_000,
        monthlyContributionCents: 100_000,
        months: 0,
        rates: rates("13.65", "4.58"),
      });
      expect(result).toMatchObject({
        finalNominalCents: 500_000,
        finalTodayCents: 500_000,
        contributedNominalCents: 500_000,
        earningsNominalCents: 0,
        earningsTodayCents: 0,
      });
      expect(result.points).toHaveLength(1);
    });

    it("aporte necessário: 0 se já tem, null se não dá mais tempo", () => {
      const r = rates("13.65", "4.58");
      const base = { months: 0, rates: r, initialCents: 500_000 };
      expect(requiredMonthlyContribution({ ...base, targetTodayCents: 500_000 })!.toNumber()).toBe(
        0,
      );
      expect(requiredMonthlyContribution({ ...base, targetTodayCents: 500_001 })).toBeNull();
      expect(
        monthsToReach({ ...base, targetTodayCents: 500_000, monthlyContributionCents: 0 }),
      ).toBe(0);
    });
  });

  describe("taxa zero", () => {
    it("sem rentabilidade e sem inflação, é a soma do que foi aplicado", () => {
      const result = project({
        initialCents: 10_000,
        monthlyContributionCents: 1_000,
        months: 24,
        rates: rates("0", "0"),
      });
      expect(result).toMatchObject({
        finalNominalCents: 34_000,
        finalTodayCents: 34_000,
        contributedNominalCents: 34_000,
        earningsNominalCents: 0,
        earningsTodayCents: 0,
      });
    });

    it("rentabilidade igual à inflação: taxa real zero exata, sem ganho em valores de hoje", () => {
      const r = rates("5", "5");
      expect(r.real.isZero()).toBe(true);
      const result = project({
        initialCents: 10_000,
        monthlyContributionCents: 1_000,
        months: 24,
        rates: r,
      });
      expect(result.finalTodayCents).toBe(34_000);
      expect(result.earningsTodayCents).toBe(0);
      // Em valor nominal, o saldo cresce com a inflação.
      expect(result.earningsNominalCents).toBeGreaterThan(0);
      expect(annuityPresentFactor(r.real, 240).toNumber()).toBe(240);
      expect(
        requiredMonthlyContribution({
          targetTodayCents: 34_000,
          initialCents: 10_000,
          months: 24,
          rates: r,
        })!.toNumber(),
      ).toBe(1_000);
    });
  });

  describe("taxa real negativa", () => {
    const r = rates("3", "6");

    it("o nominal sobe, mas o poder de compra cai", () => {
      expect(r.real.isNegative()).toBe(true);
      expect(annualRealReturnPct({ annualReturnPct: "3", annualInflationPct: "6" })).toBe("-2.83");
      const result = project({
        initialCents: 1_000_000,
        monthlyContributionCents: 10_000,
        months: 60,
        rates: r,
      });
      expect(result.earningsNominalCents).toBeGreaterThan(0);
      expect(result.earningsTodayCents).toBeLessThan(0);
      expect(result.finalTodayCents).toBeLessThan(result.contributedTodayCents);
      const expected = nominalLoop({
        initialCents: 1_000_000,
        monthlyContributionCents: 10_000,
        months: 60,
        annualReturnPct: "3",
        annualInflationPct: "6",
      });
      expect(Math.abs(result.finalNominalCents - expected.toNumber())).toBeLessThanOrEqual(1);
    });

    it("sem aporte, nunca chega a um alvo maior; com aporte, o necessário é maior que sem perda", () => {
      expect(
        monthsToReach({
          targetTodayCents: 1_000_001,
          initialCents: 1_000_000,
          monthlyContributionCents: 0,
          rates: r,
        }),
      ).toBeNull();
      const withLoss = requiredMonthlyContribution({
        targetTodayCents: 1_200_000,
        initialCents: 0,
        months: 120,
        rates: r,
      })!;
      expect(withLoss.gt(10_000)).toBe(true);
      // Fator de valor presente com r < 0 continua positivo e maior que n.
      expect(annuityPresentFactor(r.real, 120).gt(120)).toBe(true);
    });
  });

  describe("valores grandes", () => {
    it("R$ 100 bilhões iniciais e R$ 10 milhões por mês por 40 anos ficam exatos", () => {
      const r = rates("12", "4");
      const result = project({
        initialCents: MAX_AMOUNT_CENTS,
        monthlyContributionCents: 1_000_000_000,
        months: 480,
        rates: r,
      });
      const expected = nominalLoop({
        initialCents: MAX_AMOUNT_CENTS,
        monthlyContributionCents: 1_000_000_000,
        months: 480,
        annualReturnPct: "12",
        annualInflationPct: "4",
      });
      expect(Number.isSafeInteger(result.finalNominalCents)).toBe(true);
      expect(result.finalNominalCents).toBeGreaterThan(50 * MAX_AMOUNT_CENTS);
      // Diferença relativa desprezível (só o arredondamento final de cada conta).
      expect(
        dec(result.finalNominalCents).minus(expected).abs().dividedBy(expected).lt("1e-12"),
      ).toBe(true);
    });

    it("resultado acima de R$ 90 trilhões é recusado, não arredondado", () => {
      expect(() =>
        project({
          initialCents: MAX_AMOUNT_CENTS,
          monthlyContributionCents: 0,
          months: MAX_SIMULATION_MONTHS,
          rates: rates("100", "4"),
        }),
      ).toThrow(SimulationRangeError);
    });
  });
});
