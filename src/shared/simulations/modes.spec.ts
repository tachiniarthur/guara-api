import { MAX_AMOUNT_CENTS } from "../portfolio";
import { simulateGoal, simulateRetirement, simulateSpendingCut } from "./modes";
import { SimulationRangeError, monthlyRates, project } from "./projection";
import {
  SIMULATION_DISCLAIMER,
  formatMonths,
  goalSummary,
  retirementSummary,
  spendingCutSummary,
} from "./texts";

const current = monthlyRates({ annualReturnPct: "13.65", annualInflationPct: "4.58" });
const flat = monthlyRates({ annualReturnPct: "0", annualInflationPct: "0" });
const realZero = monthlyRates({ annualReturnPct: "5", annualInflationPct: "5" });
const realNegative = monthlyRates({ annualReturnPct: "3", annualInflationPct: "6" });

describe("simulador: aposentadoria", () => {
  const base = {
    currentAge: 35,
    retirementAge: 65,
    incomeUntilAge: 90,
    initialCents: 5_000_000,
    monthlyContributionCents: 100_000,
    desiredMonthlyIncomeCents: null,
  };

  it("acumula até a idade e mostra a renda em valores de hoje e nominais", () => {
    const result = simulateRetirement(base, current);
    expect(result.months).toBe(360);
    expect(result.incomeMonths).toBe(300);
    expect(result.accumulation.finalNominalCents).toBeGreaterThan(
      result.accumulation.finalTodayCents,
    );
    const { income } = result;
    expect(income.sustainableMonthlyNominalCents).toBeGreaterThan(
      income.sustainableMonthlyTodayCents,
    );
    // Gastar o patrimônio paga mais que viver só do rendimento real.
    expect(income.sustainableMonthlyTodayCents).toBeGreaterThan(income.perpetualMonthlyTodayCents!);
    expect(result.desired).toBeNull();
    expect(result.goalSuggestion).toEqual({
      targetTodayCents: result.accumulation.finalTodayCents,
      targetNominalCents: result.accumulation.finalNominalCents,
      months: 360,
    });
  });

  it("renda desejada: patrimônio necessário, falta e aporte que fecha a conta", () => {
    const result = simulateRetirement({ ...base, desiredMonthlyIncomeCents: 2_000_000 }, current);
    const desired = result.desired!;
    expect(desired.reached).toBe(false);
    expect(desired.gapTodayCents).toBe(
      desired.requiredPatrimonyTodayCents - result.accumulation.finalTodayCents,
    );
    const contribution = desired.requiredContribution!;
    expect(contribution.monthlyTodayCents).toBeGreaterThan(base.monthlyContributionCents);
    expect(contribution.lastNominalCents).toBeGreaterThan(contribution.firstNominalCents);
    // Com o aporte sugerido, a renda desejada cabe.
    const check = simulateRetirement(
      {
        ...base,
        monthlyContributionCents: contribution.monthlyTodayCents,
        desiredMonthlyIncomeCents: 2_000_000,
      },
      current,
    );
    expect(check.desired!.reached).toBe(true);
    expect(result.goalSuggestion).toEqual({
      targetTodayCents: desired.requiredPatrimonyTodayCents,
      targetNominalCents: desired.requiredPatrimonyNominalCents,
      months: 360,
    });
  });

  it("prazo zero: aposenta hoje com o que tem; sem tempo para aportar", () => {
    const result = simulateRetirement(
      { ...base, currentAge: 65, desiredMonthlyIncomeCents: 10_000_000 },
      current,
    );
    expect(result.months).toBe(0);
    expect(result.accumulation.finalTodayCents).toBe(base.initialCents);
    expect(result.desired!.reached).toBe(false);
    expect(result.desired!.requiredContribution).toBeNull();
  });

  it("taxa real zero: a renda é o patrimônio dividido pelos meses", () => {
    const result = simulateRetirement(
      { ...base, initialCents: 3_000_000, monthlyContributionCents: 0 },
      realZero,
    );
    expect(result.accumulation.finalTodayCents).toBe(3_000_000);
    expect(result.income.sustainableMonthlyTodayCents).toBe(10_000);
    expect(result.income.perpetualMonthlyTodayCents).toBeNull();
  });

  it("taxa real negativa: sem renda perpétua e renda menor que a divisão simples", () => {
    const result = simulateRetirement(
      { ...base, initialCents: 3_000_000, monthlyContributionCents: 0, currentAge: 65 },
      realNegative,
    );
    expect(result.income.perpetualMonthlyTodayCents).toBeNull();
    expect(result.income.sustainableMonthlyTodayCents).toBeLessThan(10_000);
  });

  it("idades fora de ordem são recusadas", () => {
    expect(() => simulateRetirement({ ...base, retirementAge: 30 }, current)).toThrow(RangeError);
    expect(() => simulateRetirement({ ...base, incomeUntilAge: 65 }, current)).toThrow(RangeError);
  });

  it("texto em pt-BR, com estimativa e valores de hoje", () => {
    const input = { ...base, desiredMonthlyIncomeCents: 2_000_000 };
    const text = retirementSummary(input, simulateRetirement(input, current));
    expect(text).toMatch(
      /^Nessas premissas, aos 65 anos o patrimônio estimado seria de cerca de R\$ /,
    );
    expect(text).toContain("em valores de hoje");
    expect(text).toContain("o aporte estimado seria de R$ ");
  });
});

describe("simulador: objetivo com valor e prazo", () => {
  it("aporte necessário alcança o alvo e o alvo nominal é corrigido pela inflação", () => {
    const result = simulateGoal(
      {
        targetCents: 20_000_000,
        months: 60,
        initialCents: 1_000_000,
        monthlyContributionCents: null,
      },
      current,
    );
    expect(result.targetNominalCents).toBeGreaterThan(result.targetTodayCents);
    expect(result.alreadyReached).toBe(false);
    const required = result.required!;
    expect(required.projection.finalTodayCents).toBeGreaterThanOrEqual(20_000_000);
    // Um centavo a menos por mês não chega: o aporte é o mínimo (arredondado para cima).
    const short = project({
      initialCents: 1_000_000,
      monthlyContributionCents: required.monthlyTodayCents - 1,
      months: 60,
      rates: current,
    });
    expect(short.finalTodayCents).toBeLessThan(20_000_000);
    expect(result.withContribution).toBeNull();
    expect(result.goalSuggestion).toEqual({
      targetTodayCents: 20_000_000,
      targetNominalCents: result.targetNominalCents,
      months: 60,
    });
  });

  it("com o aporte informado: onde chega e em quantos meses", () => {
    const result = simulateGoal(
      { targetCents: 20_000_000, months: 60, initialCents: 0, monthlyContributionCents: 200_000 },
      current,
    );
    const plan = result.withContribution!;
    expect(plan.reachesTarget).toBe(false);
    expect(plan.monthsToReach).toBeGreaterThan(60);
    const enough = simulateGoal(
      { targetCents: 20_000_000, months: 60, initialCents: 0, monthlyContributionCents: 400_000 },
      current,
    );
    expect(enough.withContribution!.reachesTarget).toBe(true);
    expect(enough.withContribution!.monthsToReach).toBeLessThanOrEqual(60);
  });

  it("prazo zero: já tem (aporte 0) ou não dá (null)", () => {
    const has = simulateGoal(
      {
        targetCents: 1_000_000,
        months: 0,
        initialCents: 1_000_000,
        monthlyContributionCents: null,
      },
      current,
    );
    expect(has).toMatchObject({ alreadyReached: true, targetNominalCents: 1_000_000 });
    expect(goalSummary(has)).toBe(
      "Nessas premissas, o valor que você já tem chegaria a R$ 10.000,00 sem novos aportes.",
    );
    expect(has.required).toMatchObject({
      monthlyTodayCents: 0,
      firstNominalCents: 0,
      lastNominalCents: 0,
    });
    const lacks = simulateGoal(
      {
        targetCents: 1_000_001,
        months: 0,
        initialCents: 1_000_000,
        monthlyContributionCents: null,
      },
      current,
    );
    expect(lacks.alreadyReached).toBe(false);
    expect(lacks.required).toBeNull();
    expect(goalSummary(lacks)).toBe(
      "Com prazo zero, não há tempo para aportes: o que você tem hoje não chega a R$ 10.000,01.",
    );
  });

  it("taxa zero: aporte é o que falta dividido pelos meses", () => {
    const result = simulateGoal(
      { targetCents: 1_200_000, months: 12, initialCents: 0, monthlyContributionCents: null },
      flat,
    );
    expect(result.required!.monthlyTodayCents).toBe(100_000);
    expect(result.targetNominalCents).toBe(1_200_000);
  });

  it("taxa real negativa: pede mais que a divisão simples", () => {
    const result = simulateGoal(
      { targetCents: 1_200_000, months: 12, initialCents: 0, monthlyContributionCents: null },
      realNegative,
    );
    expect(result.required!.monthlyTodayCents).toBeGreaterThan(100_000);
  });

  it("valores grandes: alvo de R$ 100 bilhões em 30 anos", () => {
    const result = simulateGoal(
      {
        targetCents: MAX_AMOUNT_CENTS,
        months: 360,
        initialCents: 0,
        monthlyContributionCents: null,
      },
      current,
    );
    expect(Number.isSafeInteger(result.targetNominalCents)).toBe(true);
    expect(result.required!.projection.finalTodayCents).toBeGreaterThanOrEqual(MAX_AMOUNT_CENTS);
  });

  it("texto com o aporte e a correção pela inflação", () => {
    const result = simulateGoal(
      { targetCents: 1_200_000, months: 12, initialCents: 0, monthlyContributionCents: null },
      flat,
    );
    expect(goalSummary(result)).toBe(
      "Nessas premissas, para juntar R$ 12.000,00 em valores de hoje (R$ 12.000,00 daqui a 1 ano), " +
        "o aporte estimado seria de R$ 1.000,00 por mês em valores de hoje, corrigido pela inflação.",
    );
  });
});

describe("simulador: cortar um gasto", () => {
  it("investido rende acima de guardar parado, que perde para a inflação", () => {
    const result = simulateSpendingCut({ monthlyAmountCents: 30_000, months: 120 }, current);
    expect(result.notInvested.nominalCents).toBe(result.invested.contributedNominalCents);
    expect(result.notInvested.todayCents).toBeLessThan(120 * 30_000);
    expect(result.differenceTodayCents).toBe(
      result.invested.finalTodayCents - result.notInvested.todayCents,
    );
    expect(result.differenceTodayCents).toBeGreaterThan(0);
    expect(result.goalSuggestion).toEqual({
      targetTodayCents: result.invested.finalTodayCents,
      targetNominalCents: result.invested.finalNominalCents,
      months: 120,
    });
    expect(spendingCutSummary(result)).toMatch(
      /^Nessas premissas, investindo o valor economizado por 10 anos, você teria cerca de R\$ /,
    );
  });

  it("taxa zero: investir ou guardar dá no mesmo", () => {
    const result = simulateSpendingCut({ monthlyAmountCents: 30_000, months: 24 }, flat);
    expect(result.invested.finalTodayCents).toBe(720_000);
    expect(result.notInvested).toEqual({ nominalCents: 720_000, todayCents: 720_000 });
    expect(result.differenceTodayCents).toBe(0);
  });

  it("prazo zero: nada acumulado", () => {
    const result = simulateSpendingCut({ monthlyAmountCents: 30_000, months: 0 }, current);
    expect(result.invested.finalNominalCents).toBe(0);
    expect(result.notInvested).toEqual({ nominalCents: 0, todayCents: 0 });
  });

  it("taxa real negativa: investido perde poder de compra, mas menos que parado", () => {
    const result = simulateSpendingCut({ monthlyAmountCents: 30_000, months: 120 }, realNegative);
    expect(result.invested.finalTodayCents).toBeLessThan(120 * 30_000);
    expect(result.differenceTodayCents).toBeGreaterThan(0);
  });

  it("valores grandes fora da realidade são recusados", () => {
    expect(() =>
      simulateSpendingCut(
        { monthlyAmountCents: MAX_AMOUNT_CENTS, months: 1200 },
        monthlyRates({ annualReturnPct: "100", annualInflationPct: "4" }),
      ),
    ).toThrow(SimulationRangeError);
  });
});

describe("simulador: textos", () => {
  it("prazo por extenso", () => {
    expect(formatMonths(0)).toBe("hoje");
    expect(formatMonths(1)).toBe("1 mês");
    expect(formatMonths(12)).toBe("1 ano");
    expect(formatMonths(27)).toBe("2 anos e 3 meses");
  });

  it("aviso de estimativa, sem promessa nem recomendação", () => {
    expect(SIMULATION_DISCLAIMER).toContain("não promessa de retorno");
    expect(SIMULATION_DISCLAIMER).toContain("não é recomendação de nenhum investimento");
  });
});
