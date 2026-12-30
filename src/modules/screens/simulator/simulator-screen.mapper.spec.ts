import type { Goal, SavedSimulation, TextPart } from "@/shared/schemas";
import { goalSimulatorQuerySchema, retirementSimulatorQuerySchema } from "@/shared/schemas";
import { toGoalSimulator } from "./goal-simulator.mapper";
import { toRetirementSimulator } from "./retirement-simulator.mapper";
import { toSavedSimulationsScreen } from "./saved-simulations.mapper";
import { type SimulatorSources, toSimulatorContext } from "./simulator-context";
import { toSpendingCutSimulator } from "./spending-cut-simulator.mapper";

const now = new Date("2026-09-20T12:00:00-03:00");

function goalOf(
  name: string,
  changes: {
    targetCents: number;
    currentCents: number;
    monthsLeft?: number;
    achieved?: boolean;
    monthlyCents?: number;
  },
): Goal {
  const {
    targetCents,
    currentCents,
    monthsLeft = 12,
    achieved = false,
    monthlyCents = 0,
  } = changes;
  return {
    id: name,
    name,
    targetCents,
    progress: {
      currentCents,
      pct: ((currentCents / targetCents) * 100).toFixed(2),
      achieved,
      monthsLeft,
      requiredContribution: { monthlyTodayCents: monthlyCents },
    },
  } as unknown as Goal;
}

const reserve = goalOf("Reserva de emergência", {
  targetCents: 3_000_000,
  currentCents: 1_589_200,
  monthlyCents: 99_000,
});
const trip = goalOf("Viagem para o Japão", {
  targetCents: 3_000_000,
  currentCents: 400_000,
  monthsLeft: 18,
});
const done = goalOf("Celular", { targetCents: 100, currentCents: 200, achieved: true });

/** Os números do design: as três simulações têm de dar o que ele mostra. */
const sources: SimulatorSources = {
  investedCents: 4_831_090,
  suggestions: {
    hasAccounts: true,
    categories: [{ categoryId: "transport", name: "Transporte", monthlyAverageCents: 39_000 }],
    subscriptions: [{ subscriptionId: "s1", name: "Netflix", monthlyAmountCents: 4_475 }],
  },
  monthly: {
    hasAccounts: true,
    months: [
      { month: "2026-07", spentCents: 0, incomeCents: 700_000, balanceCents: 200_000 },
      { month: "2026-08", spentCents: 0, incomeCents: 820_000, balanceCents: 257_506 },
      { month: "2026-09", spentCents: 0, incomeCents: 1, balanceCents: -900_000 },
    ],
  },
  investorProfile: {
    profile: "moderate",
    label: "Moderado",
  } as SimulatorSources["investorProfile"],
  belongings: [
    { kind: "real_estate", valueCents: 89_850_000, netCents: 69_850_000 },
    { kind: "vehicle", valueCents: 8_000_000, netCents: 8_000_000 },
  ] as SimulatorSources["belongings"],
  goals: [done, reserve, trip],
  annualInflationPct: "4",
};
const context = toSimulatorContext(sources, now);
const emptyContext = toSimulatorContext(
  {
    ...sources,
    investedCents: 0,
    suggestions: { hasAccounts: false, categories: [], subscriptions: [] },
    monthly: { hasAccounts: false, months: [] },
    investorProfile: null,
    belongings: [],
    goals: [],
    annualInflationPct: null,
  },
  now,
);

const plain = (text: string) => text.replaceAll("\u00a0", " ");
const textOf = (parts: TextPart[] | null) => plain((parts ?? []).map((part) => part.text).join(""));
const retirementOf = (query: Record<string, unknown> = {}, from = context) =>
  toRetirementSimulator(from, retirementSimulatorQuerySchema.parse(query));
const goalSimulationOf = (query: Record<string, unknown> = {}, from = context) =>
  toGoalSimulator(from, goalSimulatorQuerySchema.parse(query));

describe("toSimulatorContext", () => {
  it("usa o último mês fechado, a sobra média dos fechados e o mês que vem", () => {
    expect(context).toMatchObject({
      firstMonth: "2026-10-01",
      lastClosedMonth: "2026-08",
      incomeCents: 820_000,
      averageSurplusCents: 228_753,
      propertiesCents: 69_850_000,
    });
  });

  it("separa a reserva, a meta principal e os gastos para cortar", () => {
    expect(context.reserve).toBe(reserve);
    expect(context.mainGoal).toBe(trip);
    expect(context.cutSources.map((source) => source.name)).toEqual(["Transporte", "Netflix"]);
    expect(context.cutDestinations.map((item) => item.label)).toEqual([
      "Aposentadoria",
      "Reserva de emergência",
      "Viagem para o Japão",
    ]);
  });

  it("sem conta conectada, o que não se sabe fica null", () => {
    expect(emptyContext).toMatchObject({
      incomeCents: null,
      averageSurplusCents: null,
      reserve: null,
      mainGoal: null,
      realReturnPct: 4,
    });
  });
});

describe("toRetirementSimulator", () => {
  it("dá o aporte do design e o compara com as entradas e a sobra", () => {
    const screen = retirementOf();
    expect(screen.result.monthly.cents).toBe(564_000);
    expect(textOf(screen.result.detail)).toBe(
      "Patrimônio necessário: R$ 3,0 milhões · equivale a 69% das suas entradas de agosto",
    );
    expect(screen.budget.rows.map((row) => [row.title, plain(row.value), row.tone])).toEqual([
      ["Aporte necessário", "R$ 5.640/mês", "neutral"],
      ["Sobra média do mês", "R$ 2.287,53/mês", "positive"],
      ["Diferença", "R$ 3.352/mês", "negative"],
    ]);
    expect(screen.result.chart?.points).toHaveLength(26);
    // Os R$ 3 milhões de hoje, corrigidos por 4% ao ano durante 25 anos.
    expect(screen.goalDraft).toMatchObject({ targetCents: 799_750_899, targetDate: "2051-10-01" });
    expect(plain(screen.goalDraft.note ?? "")).toBe(
      "São R$ 3.000.000 em valores de hoje, corrigidos pela inflação até outubro de 2051.",
    );
  });

  it("sem a inflação salva, a meta parte do valor de hoje", () => {
    const { goalDraft } = retirementOf({}, { ...context, annualInflationPct: null });
    expect(goalDraft).toMatchObject({ targetCents: 300_000_000, note: null });
  });

  it("os meses antes do primeiro movimento não puxam a sobra média para baixo", () => {
    const empty = { spentCents: 0, incomeCents: 0, balanceCents: 0 };
    const months = [
      { month: "2026-05", ...empty },
      { month: "2026-06", ...empty },
      ...sources.monthly.months,
    ];
    const withEmptyMonths = { ...sources, monthly: { hasAccounts: true, months } };
    expect(toSimulatorContext(withEmptyMonths, now).averageSurplusCents).toBe(228_753);
  });

  it("recalcula com as premissas pedidas e soma os imóveis quando entram", () => {
    expect(retirementOf({ years: "30" }).result.monthly.cents).toBe(415_000);
    const withProperties = retirementOf({ includes: "properties" });
    expect(withProperties.goalDraft.currentAmountCents).toBe(4_831_090 + 69_850_000);
    expect(withProperties.result.monthly.cents).toBeLessThan(564_000);
    expect(withProperties.controls.includes.selectedIds).toEqual(["properties"]);
  });

  it("não oferece renda zero nem reserva que a pessoa não tem", () => {
    const lowest = retirementOf({ monthlyIncomeCents: "200000" }, emptyContext);
    expect(lowest.alternatives.rows.map((row) => row.title)).not.toContainEqual(
      expect.stringContaining("Pedir"),
    );
    expect(JSON.stringify(lowest)).not.toContain("reserva");
  });

  it("sem entradas nem sobra conhecidas, mostra travessão em vez de zero", () => {
    const screen = retirementOf({}, emptyContext);
    expect(textOf(screen.result.detail)).toBe("Patrimônio necessário: R$ 3,0 milhões");
    expect(screen.budget.rows.map((row) => row.value).slice(1)).toEqual(["—", "—"]);
    expect(screen.budget.tip).toBeNull();
  });

  it("com os meses no vermelho, a sobra aparece negativa", () => {
    const screen = retirementOf({}, { ...context, averageSurplusCents: -50_000 });
    expect(plain(screen.budget.rows[1]?.value ?? "")).toBe("−R$ 500,00/mês");
    expect(textOf(screen.budget.tip)).toContain("sem sobra");
  });
});

describe("toGoalSimulator", () => {
  it("dá o depósito do design para a meta principal", () => {
    const screen = goalSimulationOf();
    expect(screen.result.monthly.cents).toBe(131_000);
    expect(screen.result.title).toBe("Seu plano para a viagem");
    expect(screen.controls.months.hint).toBe("Viajar em abril de 2028");
    expect(textOf(screen.goals.tip)).toBe(
      "Com a reserva e a viagem juntas, você guardaria R$ 2.300/mês, perto de tudo o que sobra hoje.",
    );
  });

  it("salva com as taxas da tela, para a conta dar o mesmo valor", () => {
    expect(goalSimulationOf({ months: "24" }).save.request).toEqual({
      kind: "goal",
      name: "Viagem para o Japão",
      input: {
        targetCents: 3_000_000,
        months: 24,
        initialCents: 400_000,
        monthlyContributionCents: 94_000,
      },
      assumptions: { annualReturnPct: "11.3510", annualInflationPct: "0" },
    });
  });

  it("os controles acompanham uma meta maior do que o padrão", () => {
    const house = goalOf("Casa", { targetCents: 40_000_000, currentCents: 0, monthsLeft: 120 });
    const { controls } = goalSimulationOf({}, { ...context, mainGoal: house });
    expect(controls.cost).toMatchObject({ value: 40_000_000, max: 60_000_000 });
    expect(controls.months).toMatchObject({ value: 120, max: 180 });
  });

  it("sem meta, abre com um exemplo neutro e sem falar de reserva nem de corte", () => {
    const screen = goalSimulationOf({}, emptyContext);
    expect(screen.controls.name).toBe("Meu objetivo");
    expect(screen.alternatives.rows.map((row) => row.title)).toHaveLength(2);
    expect(textOf(screen.goals.tip)).toMatch(/^O objetivo pede R\$ [\d.]+\/mês\.$/);
  });

  it("quando a própria reserva é o objetivo, não soma o depósito dela de novo", () => {
    const screen = goalSimulationOf({}, { ...context, openGoals: [reserve], mainGoal: reserve });
    expect(textOf(screen.goals.tip)).toContain("O objetivo pede");
  });
});

describe("toSpendingCutSimulator", () => {
  it("dá a economia do design e o teto que sobra", () => {
    const screen = toSpendingCutSimulator(context, {});
    expect(screen.result.monthly.cents).toBe(31_200);
    expect(plain(screen.createBudgetLabel)).toBe("Criar teto de R$ 78");
    expect(screen.save.request?.input).toEqual({
      monthlyAmountCents: 31_200,
      months: 120,
      description: "Transporte",
    });
  });

  it("aceita uma assinatura e leva a economia para o destino escolhido", () => {
    const screen = toSpendingCutSimulator(context, {
      sourceId: "s1",
      percent: 100,
      destinationId: "Reserva de emergência",
    });
    expect(textOf(screen.controls.sourceTip)).toBe("A assinatura Netflix custa R$ 45 por mês.");
    expect(plain(screen.howItWorks.items[1]?.title ?? "")).toBe("R$ 45 para Reserva de emergência");
  });

  it("efeito nas metas: prazo sempre para cima e só metas que existem", () => {
    const query = { sourceId: "s1", percent: 100 };
    const effects = toSpendingCutSimulator(context, query).goalEffects.rows;
    // Faltam R$ 14.108 a R$ 45 por mês: 313,5 meses.
    expect(effects.find(({ title }) => title === "Reserva de emergência")?.value).toBe("314 meses");
    const withoutGoals = toSpendingCutSimulator(
      { ...context, mainGoal: null, reserve: null },
      query,
    );
    expect(withoutGoals.goalEffects.rows.map(({ title }) => title)).toEqual(["Aposentadoria"]);
  });

  it("sem histórico, explica em vez de inventar valores", () => {
    const screen = toSpendingCutSimulator(emptyContext, {});
    expect(screen.result).toMatchObject({ chart: null, monthly: { cents: null, formatted: "—" } });
    expect(screen.result.emptyMessage).toMatch(/^Sem histórico/);
    expect(screen.save.request).toBeNull();
    expect(screen.createBudgetLabel).toBe("Criar teto");
  });
});

describe("toSavedSimulationsScreen", () => {
  const saved = (item: object) =>
    toSavedSimulationsScreen([
      { id: "x", name: "X", createdAt: "2026-11-16T22:05:57.339Z", ...item } as SavedSimulation,
    ]).data[0];

  it("mostra o valor por mês que a pessoa viu ao salvar", () => {
    const goal = saved({
      kind: "goal",
      input: { targetCents: 2_900_000, months: 23, monthlyContributionCents: 131_000 },
      result: { required: { monthlyTodayCents: 37_320 } },
    });
    expect(plain(goal?.value ?? "")).toBe("R$ 1.310/mês");
    expect(goal).toMatchObject({ kindLabel: "Objetivo", savedLabel: "Salva em 16/11/2026" });
  });

  it("sem aporte informado, mostra o necessário", () => {
    const goal = saved({
      kind: "goal",
      input: { targetCents: 2_900_000, months: 23, monthlyContributionCents: null },
      result: { required: { monthlyTodayCents: 37_320 } },
    });
    expect(plain(goal?.value ?? "")).toBe("R$ 373/mês");
  });

  it("resume corte e aposentadoria", () => {
    const cut = saved({
      kind: "spending_cut",
      input: { monthlyAmountCents: 36_000, months: 6, description: "streaming" },
    });
    const retirement = saved({
      kind: "retirement",
      input: {
        retirementAge: 58,
        monthlyContributionCents: 260_000,
        desiredMonthlyIncomeCents: 1_400_000,
      },
    });
    expect(cut?.summary).toBe("streaming · por 6 meses");
    expect(plain(retirement?.summary ?? "")).toBe("aos 58 anos · renda de R$ 14.000");
  });
});
