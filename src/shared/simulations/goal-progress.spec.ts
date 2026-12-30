import {
  goalProgress,
  goalTargetFromSimulation,
  simpleGoalPace,
  wholeMonthsBetween,
} from "./goal-progress";
import { monthlyRates, project } from "./projection";

const current = monthlyRates({ annualReturnPct: "13.65", annualInflationPct: "4.58" });
const flat = monthlyRates({ annualReturnPct: "0", annualInflationPct: "0" });
const realNegative = monthlyRates({ annualReturnPct: "3", annualInflationPct: "6" });

describe("wholeMonthsBetween", () => {
  it("conta meses inteiros e nunca fica negativo", () => {
    expect(wholeMonthsBetween("2026-10-22", "2026-10-22")).toBe(0);
    expect(wholeMonthsBetween("2026-10-22", "2026-11-21")).toBe(0);
    expect(wholeMonthsBetween("2026-10-22", "2026-11-22")).toBe(1);
    expect(wholeMonthsBetween("2026-10-22", "2036-10-22")).toBe(120);
    expect(wholeMonthsBetween("2026-10-22", "2025-01-01")).toBe(0);
  });

  it("o último dia de um mês curto fecha o mês", () => {
    expect(wholeMonthsBetween("2027-01-31", "2027-02-28")).toBe(1);
    expect(wholeMonthsBetween("2026-08-31", "2027-02-28")).toBe(6);
    expect(wholeMonthsBetween("2027-01-31", "2027-02-27")).toBe(0);
  });
});

describe("goalTargetFromSimulation", () => {
  it("leva o alvo de hoje ao valor nominal na data pela inflação salva", () => {
    // R$ 100 mil de hoje, inflação de 4% ao ano, 5 anos: 100.000 × 1,04^5 = 121.665,29024.
    expect(
      goalTargetFromSimulation({
        targetTodayCents: 10_000_000,
        annualInflationPct: "4",
        months: 60,
      }),
    ).toEqual({
      targetTodayCents: 10_000_000,
      annualInflationPct: "4",
      months: 60,
      targetNominalCents: 12_166_529,
    });
  });

  it("capitaliza ao mês: 12 meses dão a inflação anual inteira; prazo zero não corrige", () => {
    const convert = (months: number) =>
      goalTargetFromSimulation({ targetTodayCents: 10_000_000, annualInflationPct: "4.58", months })
        .targetNominalCents;
    expect(convert(12)).toBe(10_458_000);
    expect(convert(0)).toBe(10_000_000);
    expect(convert(6)).toBeGreaterThan(10_000_000);
    expect(convert(6)).toBeLessThan(10_229_000);
  });
});

describe("goalProgress", () => {
  const base = { targetCents: 10_000_000, targetDate: "2036-10-22", today: "2026-10-22" };

  it("sem valor atual, só o alvo de hoje", () => {
    const progress = goalProgress({ ...base, currentCents: null, rates: current });
    expect(progress).toMatchObject({
      currentCents: null,
      pct: null,
      remainingCents: null,
      achieved: null,
      monthsLeft: 120,
      requiredContribution: null,
    });
    // R$ 100 mil daqui a 10 anos, a 4,58% ao ano, valem ~R$ 63,9 mil hoje.
    expect(progress.targetTodayCents).toBeGreaterThan(6_380_000);
    expect(progress.targetTodayCents).toBeLessThan(6_400_000);
  });

  it("sem premissas, sem alvo de hoje nem aporte, mas com a porcentagem", () => {
    const progress = goalProgress({ ...base, currentCents: 2_500_000, rates: null });
    expect(progress).toMatchObject({
      pct: "25.00",
      remainingCents: 7_500_000,
      achieved: false,
      targetTodayCents: null,
      requiredContribution: null,
    });
  });

  it("o aporte estimado leva o valor atual até o alvo na data", () => {
    const progress = goalProgress({ ...base, currentCents: 2_500_000, rates: current });
    const contribution = progress.requiredContribution!;
    expect(contribution.lastNominalCents).toBeGreaterThan(contribution.firstNominalCents);
    const projection = project({
      initialCents: 2_500_000,
      monthlyContributionCents: contribution.monthlyTodayCents,
      months: 120,
      rates: current,
    });
    expect(projection.finalNominalCents).toBeGreaterThanOrEqual(base.targetCents);
    expect(projection.finalNominalCents - base.targetCents).toBeLessThan(50_000);
  });

  it("taxa zero: o aporte é o que falta dividido pelos meses", () => {
    const progress = goalProgress({ ...base, currentCents: 4_000_000, rates: flat });
    expect(progress.targetTodayCents).toBe(10_000_000);
    expect(progress.requiredContribution).toEqual({
      monthlyTodayCents: 50_000,
      firstNominalCents: 50_000,
      lastNominalCents: 50_000,
    });
  });

  it("taxa real negativa: o valor guardado perde para a inflação e o aporte sobe", () => {
    // Mesma inflação (6%), rentabilidade de 3% contra 6%.
    const realZeroSameInflation = monthlyRates({ annualReturnPct: "6", annualInflationPct: "6" });
    const negative = goalProgress({ ...base, currentCents: 4_000_000, rates: realNegative });
    const zero = goalProgress({ ...base, currentCents: 4_000_000, rates: realZeroSameInflation });
    expect(negative.targetTodayCents).toBe(zero.targetTodayCents);
    expect(negative.requiredContribution!.monthlyTodayCents).toBeGreaterThan(
      zero.requiredContribution!.monthlyTodayCents,
    );
  });

  it("alvo alcançado: 100% ou mais e aporte zero", () => {
    const progress = goalProgress({ ...base, currentCents: 12_000_000, rates: current });
    expect(progress).toMatchObject({ pct: "120.00", remainingCents: 0, achieved: true });
    expect(progress.requiredContribution).toEqual({
      monthlyTodayCents: 0,
      firstNominalCents: 0,
      lastNominalCents: 0,
    });
  });

  it("prazo vencido sem alcançar: sem aporte possível", () => {
    const progress = goalProgress({
      ...base,
      targetDate: "2026-01-01",
      currentCents: 2_500_000,
      rates: current,
    });
    expect(progress).toMatchObject({
      monthsLeft: 0,
      achieved: false,
      targetTodayCents: 10_000_000,
      requiredContribution: null,
    });
  });
});

describe("simpleGoalPace", () => {
  const today = "2026-11-10";

  it("divide o que falta pelos meses do calendário, arredondando para cima", () => {
    expect(
      simpleGoalPace({ targetCents: 100_000, currentCents: 0, targetDate: "2027-02-01", today }),
    ).toEqual({ remainingCents: 100_000, months: 3, monthlyCents: 33_334 });
  });

  it("conta ao menos um mês e nunca falta menos que zero", () => {
    expect(
      simpleGoalPace({ targetCents: 100, currentCents: 500, targetDate: "2026-11-30", today }),
    ).toEqual({ remainingCents: 0, months: 1, monthlyCents: 0 });
  });
});
