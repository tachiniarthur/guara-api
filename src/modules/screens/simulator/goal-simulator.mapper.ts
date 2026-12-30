import {
  GOAL_DEFAULTS,
  RETIREMENT_DEFAULTS,
  SAVINGS_PLACES,
  SPENDING_CUT_DEFAULTS,
} from "@/config/simulations.config";
import {
  capitalize,
  emphasizedText,
  monthName,
  numberLabel,
  percentLabel,
  plainText,
  thousandsLabel,
  wholeMoneyLabel,
  wholeMoneyValue,
} from "@/shared/format";
import type {
  Goal,
  GoalSimulatorQuery,
  GoalSimulatorResponse,
  RowsSection,
  TextPart,
} from "@/shared/schemas";
import {
  EXTRA_START_CENTS,
  type GoalAlternative,
  type GoalPlan,
  type GoalPremises,
  planGoal,
} from "./goal-plan";
import { planRetirement } from "./retirement-plan";
import type { SimulatorContext } from "./simulator-context";
import { monthlyRateToYearlyPct, rateFromMonthly } from "./simulator-math";
import {
  longMonthYearLabel,
  perMonthLabel,
  planMonth,
  sentence,
  shortMonthYearLabel,
  toChartPoints,
  toSlices,
} from "./simulator-view";
import { cutSavings } from "./spending-cut-plan";

const DEFAULT_NAME = "Juntar para um objetivo";
const MAX_OTHER_GOALS = 2;
/** A partir desta parte da sobra, o plano "pega quase tudo". */
const TIGHT_SURPLUS_SHARE = 0.9;
/** Os controles vão pelo menos até aqui; com uma meta maior, acompanham o tamanho dela. */
const MIN_COST_RANGE = { min: 100_000, max: 10_000_000, step: 100_000 } as const;
const MIN_MONTHS_RANGE = { min: 6, max: 40 } as const;
const RANGE_HEADROOM = 1.5;

type SavingsPlace = (typeof SAVINGS_PLACES)[number];

interface GoalView {
  context: SimulatorContext;
  name: string;
  premises: GoalPremises;
  place: SavingsPlace;
  plan: GoalPlan;
  words: GoalWords;
  endMonth: string;
}

interface GoalWords {
  title: string;
  costHint: string;
  ready: string;
  achieved: string;
  ofGoal: string;
  togetherWithReserve: string;
  asks: string;
  /** "Consigo … antes de 2028?" */
  arrive: string;
  together: string;
}

const GENERIC_WORDS: GoalWords = {
  title: "Seu plano",
  costHint: "Valor total do objetivo",
  ready: "Pronto",
  achieved: "meta alcançada",
  ofGoal: "do objetivo",
  togetherWithReserve: "o objetivo juntos",
  asks: "O objetivo pede",
  arrive: "chegar lá",
  together: "o objetivo",
};

/** Um objetivo que começa com "Viagem" fala de viajar. */
const TRIP_WORDS: GoalWords = {
  title: "Seu plano para a viagem",
  costHint: "Valor total da viagem",
  ready: "Viajar",
  achieved: "hora de reservar as passagens",
  ofGoal: "da viagem",
  togetherWithReserve: "a viagem juntas",
  asks: "A viagem pede",
  arrive: "viajar",
  together: "a viagem",
};

/** A aba "Juntar para um objetivo": quanto guardar por mês para ter o valor no prazo. */
export function toGoalSimulator(
  context: SimulatorContext,
  query: GoalSimulatorQuery,
): GoalSimulatorResponse {
  const defaults = defaultGoalPremises(context);
  const place = SAVINGS_PLACES.find((item) => item.id === query.placeId) ?? SAVINGS_PLACES[0];
  const premises: GoalPremises = {
    costCents: query.costCents ?? defaults.costCents,
    months: query.months ?? defaults.months,
    savedCents: query.savedCents ?? defaults.savedCents,
    rate: rateFromMonthly(place.monthlyReturnPct),
  };
  const name = query.name ?? defaults.name;
  const plan = planGoal(premises, suggestedCutSavings(context));
  const view: GoalView = {
    context,
    name,
    premises,
    place,
    plan,
    words: name.toLowerCase().startsWith("viagem") ? TRIP_WORDS : GENERIC_WORDS,
    endMonth: planMonth(context, premises.months),
  };
  const costLabel = wholeMoneyLabel(premises.costCents);

  return {
    controls: toControls(view, defaults),
    summary: [
      {
        label: "Falta juntar",
        value: wholeMoneyLabel(Math.max(0, premises.costCents - premises.savedCents)),
      },
      { label: "Depósitos", value: `${premises.months} de ${wholeMoneyLabel(plan.depositCents)}` },
      { label: "Primeiro depósito", value: capitalize(longMonthYearLabel(context.firstMonth)) },
    ],
    result: {
      title: view.words.title,
      subtitle: `Meta de ${costLabel} em ${premises.months} meses`,
      monthlyLabel: "Guardar por mês",
      monthly: wholeMoneyValue(plan.depositCents),
      detail: toResultDetail(view),
      emptyMessage: null,
      chart: toChart(view),
      scenarios: plan.scenarios.map((scenario) => ({
        name: scenario.name,
        detail: `${scenario.months} meses`,
        value: wholeMoneyLabel(scenario.depositCents),
        isCurrent: scenario.isCurrent,
      })),
      disclaimer: "Simulação educativa. Rendimentos podem variar.",
    },
    milestones: {
      title: "Marcos do caminho",
      subtitle: "Quando você chega em cada etapa",
      items: plan.milestones.map(({ percent, cents, month }) => ({
        when: month === null ? "—" : shortMonthYearLabel(planMonth(context, month)),
        title: `${percent === 100 ? "Meta" : `${percent}%`} · ${wholeMoneyLabel(cents)}`,
        note: percent === 100 ? view.words.achieved : "o Guará avisa quando chegar",
        isDone: false,
      })),
    },
    composition: toComposition(view),
    alternatives: {
      title: "E se…",
      subtitle: "Quanto tempo leva em outros cenários",
      rows: plan.alternatives.map((alternative) => toAlternativeRow(alternative, view)),
      tip: null,
    },
    goals: toGoalsSection(view),
    save: toSave(view),
    goalDraft: {
      name,
      targetCents: premises.costCents,
      targetDate: view.endMonth,
      currentAmountCents: premises.savedCents,
      note: null,
    },
    questions: [
      `Consigo ${view.words.arrive} antes de ${view.endMonth.slice(0, 4)}?`,
      "Onde é melhor guardar esse dinheiro?",
      `Dá para juntar a reserva e ${view.words.together} ao mesmo tempo?`,
    ],
  };
}

/** As premissas da meta principal da pessoa; sem meta em aberto, um exemplo neutro. */
export function defaultGoalPremises({ mainGoal }: SimulatorContext) {
  if (!mainGoal) return GOAL_DEFAULTS;
  return {
    name: mainGoal.name,
    costCents: Math.round(mainGoal.targetCents / 100) * 100,
    months: Math.max(1, mainGoal.progress.monthsLeft),
    savedCents: mainGoal.progress.currentCents ?? 0,
  };
}

/** O rendimento da primeira opção de onde guardar, a que abre marcada. */
export function defaultGoalRate(): GoalPremises["rate"] {
  return rateFromMonthly(SAVINGS_PLACES[0].monthlyReturnPct);
}

/** Economia por mês do corte sugerido: o primeiro gasto, no percentual padrão. */
function suggestedCutSavings({ cutSources }: SimulatorContext): number {
  const [source] = cutSources;
  return source ? cutSavings(source.monthlyCents, SPENDING_CUT_DEFAULTS.percent) : 0;
}

function toControls(
  { name, premises, place, words, endMonth }: GoalView,
  defaults: ReturnType<typeof defaultGoalPremises>,
): GoalSimulatorResponse["controls"] {
  const { step } = MIN_COST_RANGE;
  const widestCost = Math.ceil((defaults.costCents * RANGE_HEADROOM) / step) * step;
  return {
    name,
    cost: {
      value: premises.costCents,
      min: Math.min(MIN_COST_RANGE.min, defaults.costCents),
      max: Math.max(MIN_COST_RANGE.max, widestCost),
      step,
      hint: words.costHint,
    },
    months: {
      value: premises.months,
      min: Math.min(MIN_MONTHS_RANGE.min, defaults.months),
      max: Math.max(MIN_MONTHS_RANGE.max, Math.ceil(defaults.months * RANGE_HEADROOM)),
      step: 1,
      hint: `${words.ready} em ${longMonthYearLabel(endMonth)}`,
    },
    saved: { cents: premises.savedCents, hint: `Separado no ${place.label}` },
    place: {
      options: SAVINGS_PLACES.map(({ id, label }) => ({ id, label })),
      selectedIds: [place.id],
    },
    placeNote: `Rendimento estimado de ${monthlyReturnLabel(place)} ao mês, já descontado o imposto.`,
  };
}

function toResultDetail({ context, plan }: GoalView): TextPart[] {
  const surplusCents = context.averageSurplusCents ?? 0;
  // Sem sobra não há com o que comparar.
  if (surplusCents <= 0) return [plainText("Acompanhado pelo Guará")];
  const share = Math.round((plan.depositCents / surplusCents) * 100);
  return sentence`Equivale a ${percentLabel(share)} do que costuma sobrar no mês · acompanhado pelo Guará`;
}

function toChart({ context, premises, plan, endMonth }: GoalView) {
  const { months, costCents } = premises;
  const labelAt = (month: number) => shortMonthYearLabel(planMonth(context, month));
  const ticks = new Set([0, Math.round(months / 3), Math.round((2 * months) / 3), months]);
  return {
    description:
      `Dinheiro guardado mês a mês até ${longMonthYearLabel(endMonth)}, ` +
      `chegando a ${wholeMoneyLabel(plan.finalCents)}.`,
    points: toChartPoints(plan.points, (point) => labelAt(point.month)),
    goal: { cents: costCents, label: `Meta ${wholeMoneyLabel(costCents)}` },
    ticks: [...ticks].map((month) => ({ pointIndex: month, label: labelAt(month) })),
  };
}

function toComposition({
  premises,
  plan,
  words,
  endMonth,
}: GoalView): GoalSimulatorResponse["composition"] {
  const thousandsValue = (cents: number) => ({ cents, formatted: thousandsLabel(cents) });
  const slices = toSlices([
    { id: "saved", label: "Já guardado", amount: thousandsValue(premises.savedCents) },
    { id: "deposits", label: "Seus depósitos", amount: thousandsValue(plan.depositsCents) },
    { id: "earnings", label: "Rendimento", amount: thousandsValue(plan.earningsCents) },
  ]);
  const earningsShare = slices.find((slice) => slice.id === "earnings")?.share.formatted ?? "0%";
  return {
    title: "De onde vem o dinheiro",
    subtitle: `Em ${longMonthYearLabel(endMonth)}`,
    slices,
    tip: [
      ...sentence`O rendimento paga cerca de ${earningsShare}`,
      plainText(` ${words.ofGoal}. Guardar na conta corrente não renderia nada.`),
    ],
  };
}

function toAlternativeRow(
  { kind, initialCents, monthlyCents, months }: GoalAlternative,
  { context, premises, words }: GoalView,
): RowsSection["rows"][number] {
  const title =
    kind === "extra_start"
      ? `Começar com ${wholeMoneyLabel(initialCents)}`
      : `Guardar ${wholeMoneyLabel(monthlyCents)} por mês`;
  if (months === null) return { title, detail: "não chega à meta", value: "—", tone: "muted" };
  const note = alternativeNote(kind, context);
  const readyLabel = words === TRIP_WORDS ? "viagem" : "pronto";
  const month = shortMonthYearLabel(planMonth(context, months));
  return {
    title,
    detail: `${readyLabel} em ${month}${note ? ` · ${note}` : ""}`,
    value: `${months} meses`,
    tone: months > premises.months ? "negative" : "positive",
  };
}

function alternativeNote(kind: GoalAlternative["kind"], context: SimulatorContext): string | null {
  switch (kind) {
    case "round_deposit":
      return null;
    case "with_cut":
      return `somando o corte de ${context.cutSources[0]?.name ?? "um gasto"}`;
    case "extra_start": {
      const reserveCents = context.reserve?.progress.currentCents ?? 0;
      return reserveCents >= EXTRA_START_CENTS ? "usando parte da reserva" : null;
    }
  }
}

function toGoalsSection({ context, name, plan, words }: GoalView): RowsSection {
  const otherGoals = context.openGoals.filter((goal) => goal !== context.mainGoal);
  const retirement = planRetirement({
    ...RETIREMENT_DEFAULTS,
    realReturnPct: context.realReturnPct,
    initialCents: context.investedCents,
  });
  return {
    title: "Suas metas",
    subtitle: "Acompanhadas pelo Guará",
    rows: [
      ...otherGoals.slice(0, MAX_OTHER_GOALS).map(toOtherGoalRow),
      {
        title: name || "Seu objetivo",
        detail: `esta simulação · começa em ${monthName(context.firstMonth)}`,
        value: "novo",
        tone: "highlight",
      },
      {
        title: "Aposentadoria",
        detail: `em simulação · aporte de ${perMonthLabel(retirement.depositCents)}`,
        value: "—",
        tone: "muted",
      },
    ],
    tip: toGoalsTip(context, plan, words),
  };
}

function toOtherGoalRow(goal: Goal): RowsSection["rows"][number] {
  return {
    title: goal.name,
    detail: `${wholeMoneyLabel(goal.progress.currentCents ?? 0)} de ${wholeMoneyLabel(goal.targetCents)}`,
    value: `${numberLabel(Math.round(Number(goal.progress.pct ?? 0)))}%`,
    tone: "info",
  };
}

function toGoalsTip(
  { reserve, mainGoal, averageSurplusCents }: SimulatorContext,
  plan: GoalPlan,
  words: GoalWords,
): TextPart[] {
  // Se a própria reserva é o objetivo simulado, não soma o depósito dela de novo.
  const otherReserve = reserve === mainGoal ? null : reserve;
  const reserveDeposit = otherReserve?.progress.requiredContribution?.monthlyTodayCents ?? 0;
  const totalCents = plan.depositCents + reserveDeposit;
  return [
    plainText(
      otherReserve
        ? `Com a reserva e ${words.togetherWithReserve}, você guardaria `
        : `${words.asks} `,
    ),
    emphasizedText(perMonthLabel(totalCents)),
    plainText(surplusRemark(totalCents, averageSurplusCents)),
  ];
}

function surplusRemark(totalCents: number, surplusCents: number | null): string {
  if (surplusCents === null) return ".";
  if (surplusCents <= 0) return ", e hoje os meses fecham sem sobra.";
  return totalCents >= surplusCents * TIGHT_SURPLUS_SHARE
    ? ", perto de tudo o que sobra hoje."
    : ".";
}

function toSave({
  name,
  premises,
  place,
  plan,
  endMonth,
}: GoalView): GoalSimulatorResponse["save"] {
  const saveName = name || DEFAULT_NAME;
  return {
    name: saveName,
    value: perMonthLabel(plan.depositCents),
    summary: `${wholeMoneyLabel(premises.costCents)} em ${longMonthYearLabel(endMonth)}`,
    request: {
      kind: "goal",
      name: saveName,
      input: {
        targetCents: premises.costCents,
        months: premises.months,
        initialCents: premises.savedCents,
        monthlyContributionCents: plan.depositCents,
      },
      // O preço e o rendimento desta tela são nominais: sem inflação, a conta salva bate com ela.
      assumptions: {
        annualReturnPct: monthlyRateToYearlyPct(place.monthlyReturnPct),
        annualInflationPct: "0",
      },
    },
  };
}

function monthlyReturnLabel({ monthlyReturnPct }: SavingsPlace): string {
  return `${monthlyReturnPct.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}
