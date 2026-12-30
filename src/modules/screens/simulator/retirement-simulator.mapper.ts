import { RETIREMENT_DEFAULTS } from "@/config/simulations.config";
import {
  compactMoneyLabel,
  millionsLabel,
  moneyLabel,
  numberLabel,
  plainText,
  spelledMoneyLabel,
  wholeMoneyLabel,
  wholeMoneyValue,
  withSign,
  perMonthLabel,
} from "@/shared/format";
import { goalTargetFromSimulation } from "@/shared/simulations";
import type {
  RetirementSimulatorQuery,
  RetirementSimulatorResponse,
  RowsSection,
  TextPart,
} from "@/shared/schemas";
import {
  EXTRA_START_CENTS,
  type RetirementAlternative,
  type RetirementPlan,
  type RetirementPremises,
  planRetirement,
  projectSaving,
  wealthForIncome,
} from "./retirement-plan";
import type { SimulatorContext } from "./simulator-context";
import {
  lastMonthLabel,
  longMonthYearLabel,
  planMonth,
  realReturnHint,
  sentence,
  toChartPoints,
  toSlices,
} from "./simulator-view";

const MAX_CHART_TICKS = 5;

const INCLUDE_OPTIONS = [
  { id: "private_pension", label: "Previdência privada" },
  { id: "social_security", label: "INSS estimado" },
  { id: "properties", label: "Imóveis" },
] as const;

interface RetirementView {
  context: SimulatorContext;
  premises: RetirementPremises;
  plan: RetirementPlan;
  startYear: number;
  retireYear: number;
}

/** A aba "Aposentadoria": o aporte por mês para viver da renda desejada, em valores de hoje. */
export function toRetirementSimulator(
  context: SimulatorContext,
  query: RetirementSimulatorQuery,
): RetirementSimulatorResponse {
  const investedCents = query.investedCents ?? context.investedCents;
  const premises: RetirementPremises = {
    years: query.years ?? RETIREMENT_DEFAULTS.years,
    monthlyIncomeCents: query.monthlyIncomeCents ?? RETIREMENT_DEFAULTS.monthlyIncomeCents,
    realReturnPct: query.realReturnPct ?? context.realReturnPct,
    withdrawalPct: query.withdrawalPct ?? RETIREMENT_DEFAULTS.withdrawalPct,
    initialCents:
      investedCents + (query.includes.includes("properties") ? context.propertiesCents : 0),
  };
  const startYear = Number(context.firstMonth.slice(0, 4));
  const retireYear = startYear + premises.years;
  const plan = planRetirement(premises);
  const view: RetirementView = { context, premises, plan, startYear, retireYear };
  const incomeLabel = wholeMoneyLabel(premises.monthlyIncomeCents);

  return {
    controls: toControls(view, investedCents, query.includes),
    summary: [
      { label: "Suas entradas hoje", value: perMonthLabel(context.incomeCents) },
      { label: "Perfil de investidor", value: context.profileLabel },
      { label: "Valores", value: "corrigidos pela inflação" },
    ],
    result: {
      title: "O caminho do seu futuro",
      subtitle: `Aposentadoria em ${premises.years} anos, em valores de hoje`,
      monthlyLabel: "Aporte mensal necessário",
      monthly: wholeMoneyValue(plan.depositCents),
      detail: toResultDetail(view),
      emptyMessage: null,
      chart: toChart(view),
      scenarios: [],
      disclaimer: "Simulação educativa em valores de hoje. Não é recomendação de investimento.",
    },
    milestones: {
      title: "Marcos do caminho",
      subtitle: "Quando o patrimônio chega em cada etapa",
      items: plan.milestones.map((step) => ({
        when: step.month === null ? "—" : planMonth(context, step.month).slice(0, 4),
        title: compactMoneyLabel(step.cents, 0),
        note: step.note ?? `meta: renda de ${incomeLabel}/mês`,
        isDone: false,
      })),
    },
    composition: toComposition(view),
    alternatives: {
      title: "E se…",
      subtitle: "Como o aporte muda com outras escolhas",
      rows: plan.alternatives.map((alternative) => toAlternativeRow(alternative, view)),
      tip: null,
    },
    budget: toBudget(view),
    save: {
      name: `Aposentadoria em ${premises.years} anos`,
      value: perMonthLabel(plan.depositCents),
      summary: `para ${incomeLabel} de renda em ${retireYear}`,
    },
    goalDraft: {
      name: "Aposentadoria",
      ...toGoalTarget(view),
      currentAmountCents: premises.initialCents,
    },
    questions: [
      "Como chegar lá sem apertar tanto o mês?",
      "Vale incluir previdência privada?",
      "Qual carteira combina com essa meta?",
    ],
  };
}

/**
 * O patrimônio da simulação está em reais de hoje; a meta guarda o valor na data dela, já
 * corrigido pela inflação.
 */
function toGoalTarget({ context, premises, plan }: RetirementView) {
  const months = premises.years * 12;
  const { annualInflationPct } = context;
  const targetDate = planMonth(context, months);
  if (annualInflationPct === null) return { targetDate, targetCents: plan.goalCents, note: null };
  const { targetNominalCents } = goalTargetFromSimulation({
    targetTodayCents: plan.goalCents,
    annualInflationPct,
    months,
  });
  return {
    targetDate,
    targetCents: targetNominalCents,
    note:
      `São ${wholeMoneyLabel(plan.goalCents)} em valores de hoje, corrigidos pela inflação até ` +
      `${longMonthYearLabel(targetDate)}.`,
  };
}

function toControls(
  { context, premises, retireYear }: RetirementView,
  investedCents: number,
  includes: RetirementSimulatorQuery["includes"],
): RetirementSimulatorResponse["controls"] {
  const needsConnection = includes.some((item) => item !== "properties");
  return {
    years: {
      value: premises.years,
      min: 5,
      max: 45,
      step: 1,
      hint: `Aposentar em ${retireYear}`,
    },
    monthlyIncome: {
      value: premises.monthlyIncomeCents,
      min: 200_000,
      max: 2_200_000,
      step: 50_000,
      hint: "Em valores de hoje",
    },
    invested: { cents: investedCents, hint: "Puxado da sua carteira" },
    realReturn: {
      value: premises.realReturnPct,
      min: 1,
      max: 7.5,
      step: 0.1,
      hint: realReturnHint(context),
    },
    withdrawal: {
      value: premises.withdrawalPct,
      min: 2,
      max: 7,
      step: 0.1,
      hint: "Quanto do patrimônio você usa por ano",
    },
    includes: { options: [...INCLUDE_OPTIONS], selectedIds: includes },
    includesNote: needsConnection
      ? "Previdência e INSS entram na conta quando você conectar. Imóveis já somam ao investido."
      : "Imóveis e INSS não entram por padrão. Marque para ver o efeito.",
  };
}

function toResultDetail({ context, plan }: RetirementView): TextPart[] {
  const goal = sentence`Patrimônio necessário: ${spelledMoneyLabel(plan.goalCents)}`;
  // Sem entradas conhecidas não há com o que comparar.
  if (!context.incomeCents) return goal;
  const incomeShare = Math.round((plan.depositCents / context.incomeCents) * 100);
  return [
    ...goal,
    plainText(` · equivale a ${incomeShare}% das suas entradas de ${lastMonthLabel(context)}`),
  ];
}

function toChart({ premises, plan, startYear, retireYear }: RetirementView) {
  const yearsPerTick = Math.max(1, Math.ceil(premises.years / MAX_CHART_TICKS));
  const tickCount = Math.floor(premises.years / yearsPerTick) + 1;
  return {
    description:
      `Patrimônio projetado de ${startYear} a ${retireYear}, chegando a ` +
      `${spelledMoneyLabel(plan.finalCents)}. A área cinza mostra quanto vem dos seus aportes.`,
    points: toChartPoints(plan.points, (point) => String(startYear + point.month / 12)),
    goal: { cents: plan.goalCents, label: `Meta ${millionsLabel(plan.goalCents, 1)}` },
    ticks: Array.from({ length: tickCount }, (_, index) => ({
      pointIndex: index * yearsPerTick,
      label: String(startYear + index * yearsPerTick),
    })),
  };
}

function toComposition({
  plan,
  retireYear,
}: RetirementView): RetirementSimulatorResponse["composition"] {
  const slices = toSlices([
    {
      id: "deposits",
      label: "Seus aportes",
      amount: { cents: plan.contributedCents, formatted: millionsLabel(plan.contributedCents) },
    },
    {
      id: "earnings",
      label: "Juros compostos",
      amount: { cents: plan.earningsCents, formatted: millionsLabel(plan.earningsCents) },
    },
  ]);
  const earningsShare = slices.find((slice) => slice.id === "earnings")?.share.formatted ?? "0%";
  return {
    title: "De onde vem o dinheiro",
    subtitle: `Em ${retireYear}, o que é seu e o que são juros`,
    slices,
    tip: sentence`Quase ${earningsShare} da meta vem dos juros. Quanto antes começar, maior essa parte.`,
  };
}

function toAlternativeRow(
  { kind, premises, depositCents }: RetirementAlternative,
  { context, plan, startYear }: RetirementView,
): RowsSection["rows"][number] {
  const { title, detail } = describeAlternative(kind, premises, { context, startYear });
  const difference = depositCents - plan.depositCents;
  return {
    title,
    detail: `${detail} · ${withSign(difference, wholeMoneyLabel(Math.abs(difference)))}`,
    value: perMonthLabel(depositCents),
    tone: depositCents <= plan.depositCents ? "positive" : "negative",
  };
}

function describeAlternative(
  kind: RetirementAlternative["kind"],
  premises: RetirementPremises,
  { context, startYear }: Pick<RetirementView, "context" | "startYear">,
): { title: string; detail: string } {
  switch (kind) {
    case "later":
      return {
        title: "Aposentar 5 anos depois",
        detail: `em ${startYear + premises.years}, com ${premises.years} anos de aportes`,
      };
    case "lower_income":
      return {
        title: `Pedir ${wholeMoneyLabel(premises.monthlyIncomeCents)} por mês`,
        detail: `patrimônio de ${compactMoneyLabel(wealthForIncome(premises).toNumber(), 1)}`,
      };
    case "extra_start": {
      const reserveCents = context.reserve?.progress.currentCents ?? 0;
      return {
        title: "Começar com R$ 20 mil a mais",
        detail:
          reserveCents >= EXTRA_START_CENTS ? "usando parte da reserva" : "com um valor extra",
      };
    }
    case "bolder":
      return {
        title: `Render ${numberLabel(premises.realReturnPct)}% ao ano`,
        detail: "carteira mais arrojada",
      };
  }
}

function toBudget({ context, premises, plan, retireYear }: RetirementView): RowsSection {
  const surplusCents = context.averageSurplusCents;
  const gapCents = surplusCents === null ? null : plan.depositCents - surplusCents;
  return {
    title: "Cabe no seu orçamento?",
    subtitle: "Comparado com o que costuma sobrar no mês",
    rows: [
      {
        title: "Aporte necessário",
        detail: null,
        value: perMonthLabel(plan.depositCents),
        tone: "neutral",
      },
      {
        title: "Sobra média do mês",
        detail: "entradas menos saídas",
        value: surplusCents === null ? "—" : `${signedMoneyLabel(surplusCents)}/mês`,
        tone: surplusCents === null ? "muted" : surplusCents < 0 ? "negative" : "positive",
      },
      toGapRow(gapCents),
    ],
    tip: toBudgetTip(premises, surplusCents, retireYear),
  };
}

function toGapRow(gapCents: number | null): RowsSection["rows"][number] {
  if (gapCents === null) {
    return { title: "Diferença", detail: "sem sobra para comparar", value: "—", tone: "muted" };
  }
  const isMissing = gapCents > 0;
  return {
    title: "Diferença",
    detail: isMissing ? "o que falta por mês" : "cabe na sobra de hoje",
    value: perMonthLabel(Math.abs(gapCents)),
    tone: isMissing ? "negative" : "positive",
  };
}

function toBudgetTip(
  premises: RetirementPremises,
  surplusCents: number | null,
  retireYear: number,
): TextPart[] | null {
  if (surplusCents === null) return null;
  if (surplusCents <= 0) {
    return [
      plainText("Hoje os meses fecham sem sobra. Cortar um gasto abre espaço para o aporte."),
    ];
  }
  const { finalCents, monthlyIncomeCents } = projectSaving(premises, surplusCents);
  return [
    ...sentence`Guardando só a sobra de hoje, você chegaria a ${compactMoneyLabel(finalCents)}`,
    plainText(` em ${retireYear}, uma renda de `),
    ...sentence`${perMonthLabel(monthlyIncomeCents)}.`,
  ];
}

/** Com o "−" das telas, e não o hífen da moeda. */
function signedMoneyLabel(cents: number): string {
  return cents < 0 ? withSign(cents, moneyLabel(-cents)) : moneyLabel(cents);
}
