import { RETIREMENT_DEFAULTS, SPENDING_CUT_DEFAULTS } from "@/config/simulations.config";
import {
  EMPTY_LABEL,
  countLabel,
  emphasizedText,
  monthName,
  plainText,
  thousandsLabel,
  wholeMoneyLabel,
  wholeMoneyValue,
  withSign,
} from "@/shared/format";
import type {
  RowsSection,
  SpendingCutSimulatorQuery,
  SpendingCutSimulatorResponse,
  TextPart,
} from "@/shared/schemas";
import { defaultGoalPremises, defaultGoalRate } from "./goal-simulator.mapper";
import { planGoal } from "./goal-plan";
import { planRetirement } from "./retirement-plan";
import type { CutSource, SimulatorContext } from "./simulator-context";
import { perMonthLabel, realReturnHint, sentence, toChartPoints } from "./simulator-view";
import {
  CUT_PROJECTION_YEARS,
  type SpendingCutPlan,
  type SpendingCutPremises,
  planSpendingCut,
} from "./spending-cut-plan";

const YEARS_PER_TICK = 2;
const MAX_OTHER_CUTS = 3;

interface CutView {
  context: SimulatorContext;
  source: CutSource | null;
  destination: { id: string; label: string };
  premises: Omit<SpendingCutPremises, "monthlyCents">;
  /** `null` sem gasto com histórico. */
  plan: SpendingCutPlan | null;
}

/** A aba "Cortar um gasto": quanto a economia por mês vira com o tempo. */
export function toSpendingCutSimulator(
  context: SimulatorContext,
  query: SpendingCutSimulatorQuery,
): SpendingCutSimulatorResponse {
  const { cutSources, cutDestinations } = context;
  const source = cutSources.find((item) => item.id === query.sourceId) ?? cutSources[0] ?? null;
  const premises = {
    percent: query.percent ?? SPENDING_CUT_DEFAULTS.percent,
    realReturnPct: query.realReturnPct ?? SPENDING_CUT_DEFAULTS.realReturnPct,
  };
  const view: CutView = {
    context,
    source,
    destination: cutDestinations.find((item) => item.id === query.destinationId) ??
      cutDestinations[0] ?? { id: "", label: "—" },
    premises,
    plan: source && planSpendingCut({ ...premises, monthlyCents: source.monthlyCents }),
  };

  return {
    controls: toControls(view),
    summary: [
      { label: "Teto novo", value: perMonthLabel(view.plan?.limitCents ?? null) },
      { label: "Economia", value: perMonthLabel(view.plan?.savingsCents ?? null) },
      { label: "Começa em", value: monthName(context.firstMonth) },
    ],
    result: toResult(view),
    horizons: toHorizons(view),
    goalEffects: toGoalEffects(view),
    otherCuts: toOtherCuts(view),
    howItWorks: toHowItWorks(view),
    save: toSave(view),
    createBudgetLabel: view.plan
      ? `Criar teto de ${wholeMoneyLabel(view.plan.limitCents)}`
      : "Criar teto",
    questions: [
      "Quais gastos mais cresceram este ano?",
      "O que acontece se eu passar do teto?",
      source ? `Quanto gasto com ${sourcePhrase(source)} por mês?` : "Onde dá para economizar?",
    ],
  };
}

function toControls(view: CutView): SpendingCutSimulatorResponse["controls"] {
  const { context, source, destination, premises, plan } = view;
  return {
    source: {
      options: context.cutSources.map(({ id, name }) => ({ id, label: name })),
      selectedIds: source ? [source.id] : [],
    },
    sourceTip: toSourceTip(source),
    percent: {
      value: premises.percent,
      min: 10,
      max: 100,
      step: 5,
      hint: plan
        ? `Fica um teto de ${wholeMoneyLabel(plan.limitCents)} por mês para emergências`
        : "Sem média para calcular",
    },
    realReturn: {
      value: premises.realReturnPct,
      min: 1,
      max: 7.5,
      step: 0.1,
      hint: realReturnHint(context),
    },
    destination: { options: context.cutDestinations, selectedIds: [destination.id] },
  };
}

function toSourceTip(source: CutSource | null): TextPart[] {
  if (!source) {
    return [plainText("Ainda não temos 3 meses de lançamentos desse gasto para calcular a média.")];
  }
  const amount = emphasizedText(`${wholeMoneyLabel(source.monthlyCents)} por mês`);
  return source.kind === "subscription"
    ? [plainText(`A assinatura ${source.name} custa `), amount, plainText(".")]
    : [
        plainText("Você gastou em média "),
        amount,
        plainText(` com ${sourcePhrase(source)} nos últimos 3 meses.`),
      ];
}

function toResult({ plan }: CutView): SpendingCutSimulatorResponse["result"] {
  const texts = {
    title: "O que esse corte vira",
    subtitle: "Economia investida todo mês, em valores de hoje",
    monthlyLabel: "Economia por mês",
    disclaimer: "O teto avisa quando você chegar perto do limite. Simulação educativa.",
  };
  if (!plan) {
    return {
      ...texts,
      monthly: wholeMoneyValue(null),
      detail: [],
      emptyMessage:
        "Sem histórico desse gasto. Quando tivermos 3 meses de lançamentos, o Guará mostra quanto esse corte vira.",
      chart: null,
      scenarios: [],
    };
  }
  return {
    ...texts,
    monthly: wholeMoneyValue(plan.savingsCents),
    detail: [
      emphasizedText(wholeMoneyLabel(plan.yearlyCents)),
      plainText(` por ano · ${thousandsLabel(plan.finalCents)} em ${CUT_PROJECTION_YEARS} anos`),
    ],
    emptyMessage: null,
    chart: toChart(plan),
    scenarios: plan.scenarios.map((scenario) => ({
      name: scenario.name,
      detail: `${scenario.percent}% · ${wholeMoneyLabel(scenario.limitCents)} de teto`,
      value: wholeMoneyLabel(scenario.savingsCents),
      isCurrent: scenario.isCurrent,
    })),
  };
}

function toChart(plan: SpendingCutPlan) {
  const tickCount = CUT_PROJECTION_YEARS / YEARS_PER_TICK + 1;
  return {
    description:
      `Economia de ${wholeMoneyLabel(plan.savingsCents)} por mês investida por ` +
      `${CUT_PROJECTION_YEARS} anos, chegando a cerca de ${thousandsLabel(plan.finalCents)}.`,
    points: toChartPoints(plan.points, ({ month }) =>
      month === 0 ? "Hoje" : `Em ${yearsLabel(month / 12)}`,
    ),
    goal: null,
    ticks: Array.from({ length: tickCount }, (_, index) => {
      const years = index * YEARS_PER_TICK;
      return { pointIndex: years, label: years === 0 ? "hoje" : yearsLabel(years) };
    }),
  };
}

function toHorizons({ plan }: CutView): RowsSection {
  return {
    title: "Quanto vira com o tempo",
    subtitle: "Investindo a economia todo mês",
    rows: (plan?.horizons ?? []).map((horizon) => ({
      title: `Em ${yearsLabel(horizon.years)}`,
      detail: `guardado ${thousandsLabel(horizon.savedCents)}`,
      value: thousandsLabel(horizon.valueCents),
      tone: "positive",
    })),
    tip: null,
  };
}

function toGoalEffects({ context, plan }: CutView): RowsSection {
  const savingsCents = plan?.savingsCents ?? 0;
  return {
    title: "Efeito nas suas metas",
    subtitle: "Se a economia for para cada uma",
    rows: [
      toRetirementEffect(context, savingsCents),
      ...toMainGoalEffect(context, savingsCents),
      ...toReserveEffect(context, savingsCents),
    ],
    tip: null,
  };
}

function toRetirementEffect(context: SimulatorContext, savingsCents: number) {
  const retirement = planRetirement({
    ...RETIREMENT_DEFAULTS,
    realReturnPct: context.realReturnPct,
    initialCents: context.investedCents,
  });
  const gapCents = Math.max(0, retirement.depositCents - (context.averageSurplusCents ?? 0));
  const gapAfterCents = Math.max(0, gapCents - savingsCents);
  return {
    title: "Aposentadoria",
    detail: `o que falta por mês cai de ${wholeMoneyLabel(gapCents)} para ${wholeMoneyLabel(gapAfterCents)}`,
    value: withSign(-savingsCents, wholeMoneyLabel(savingsCents)),
    tone: "positive" as const,
  };
}

function toMainGoalEffect(context: SimulatorContext, savingsCents: number): RowsSection["rows"] {
  if (!context.mainGoal) return [];
  const { name, ...premises } = defaultGoalPremises(context);
  const plan = planGoal({ ...premises, rate: defaultGoalRate() }, savingsCents);
  const withCut = plan.alternatives.find((alternative) => alternative.kind === "with_cut");
  return [
    {
      title: name,
      detail: `somando ${wholeMoneyLabel(savingsCents)} ao plano de ${wholeMoneyLabel(plan.depositCents)}`,
      value: monthsLabel(withCut?.months ?? null),
      tone: "positive",
    },
  ];
}

function toReserveEffect({ reserve }: SimulatorContext, savingsCents: number): RowsSection["rows"] {
  if (!reserve) return [];
  const missingCents = Math.max(0, reserve.targetCents - (reserve.progress.currentCents ?? 0));
  return [
    {
      title: reserve.name,
      detail: `faltam ${wholeMoneyLabel(missingCents)} para completar`,
      value: monthsLabel(savingsCents > 0 ? Math.ceil(missingCents / savingsCents) : null),
      tone: "info",
    },
  ];
}

function monthsLabel(months: number | null): string {
  return months === null ? EMPTY_LABEL : countLabel(months, "mês", "meses");
}

function toOtherCuts({ context, source }: CutView): RowsSection {
  const suggestions = context.subscriptions
    .slice(0, MAX_OTHER_CUTS)
    .filter((subscription) => subscription.subscriptionId !== source?.id);
  const totalCents = suggestions.reduce((sum, item) => sum + item.monthlyAmountCents, 0);
  return {
    title: "Outros cortes possíveis",
    subtitle: "O Guará encontrou nos seus gastos",
    rows: suggestions.map((subscription) => ({
      title: subscription.name,
      detail: "assinatura ativa",
      value: wholeMoneyLabel(subscription.monthlyAmountCents),
      tone: "positive",
    })),
    tip:
      totalCents > 0
        ? [
            ...sentence`Somando tudo, dá para liberar até ${`${wholeMoneyLabel(totalCents)} por mês`}`,
            plainText(" sem mexer em moradia e mercado."),
          ]
        : null,
  };
}

function toHowItWorks({
  context,
  source,
  destination,
  plan,
}: CutView): SpendingCutSimulatorResponse["howItWorks"] {
  const limitLabel = wholeMoneyLabel(plan?.limitCents ?? null);
  const [halfWarning, lastWarning] = plan?.warningCents ?? [null, null];
  return {
    title: "Como vai funcionar",
    subtitle: "Depois de salvar o corte",
    items: [
      {
        when: "Hoje",
        title: `Teto de ${limitLabel} para ${source ? sourcePhrase(source) : "esse gasto"}`,
        note: plan
          ? `avisos em ${wholeMoneyLabel(halfWarning)} e ${wholeMoneyLabel(lastWarning)}`
          : "—",
        isDone: true,
      },
      {
        when: "Todo mês",
        title: `${wholeMoneyLabel(plan?.savingsCents ?? null)} para ${destination.label}`,
        note: `a partir de ${monthName(context.firstMonth)}`,
        isDone: false,
      },
      {
        when: "Se passar",
        title: "O Guará confirma com você",
        note: "nada é bloqueado",
        isDone: false,
      },
    ],
  };
}

function toSave({ source, premises, plan }: CutView): SpendingCutSimulatorResponse["save"] {
  const name = `Cortar ${premises.percent}% de ${source ? source.name.toLowerCase() : "um gasto"}`;
  const savingsCents = plan?.savingsCents ?? 0;
  return {
    name,
    value: perMonthLabel(plan?.savingsCents ?? null),
    summary: plan
      ? `${thousandsLabel(plan.finalCents)} em ${CUT_PROJECTION_YEARS} anos`
      : "sem histórico desse gasto",
    request:
      source && savingsCents > 0
        ? {
            kind: "spending_cut",
            name,
            input: {
              monthlyAmountCents: savingsCents,
              months: CUT_PROJECTION_YEARS * 12,
              description: source.name,
            },
            // O rendimento desta tela já é acima da inflação.
            assumptions: {
              annualReturnPct: String(premises.realReturnPct),
              annualInflationPct: "0",
            },
          }
        : null,
  };
}

/** O gasto no meio de uma frase: "alimentação" ou "a assinatura Netflix". */
function sourcePhrase({ kind, name }: CutSource): string {
  return kind === "subscription" ? `a assinatura ${name}` : name.toLowerCase();
}

function yearsLabel(years: number): string {
  return `${years} ${years === 1 ? "ano" : "anos"}`;
}
