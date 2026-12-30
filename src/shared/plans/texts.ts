/**
 * Textos dos planos para as telas de escolha e de "Planos". Os números vêm sempre dos limites do
 * catálogo; aqui ficam só as frases. TS puro.
 */
import { capitalize, countLabel, joinWithAnd } from "../format";
import type { PlanDefinition, PlanId, PlanLimits, SupportChannel } from "./catalog";

/** O plano em destaque na escolha. */
export const FEATURED_PLAN: PlanId = "plus";

const EXPORT_FORMATS = "PDF, Excel e CSV";

const SUPPORT_NAMES: Record<SupportChannel, string> = {
  email: "e-mail",
  whatsapp: "WhatsApp",
  advisor: "advisor",
};

/** Frase curta de cada plano. */
export const PLAN_PITCHES: Record<PlanId, string> = {
  basic: "Para começar a organizar seus gastos.",
  plus: "Para ter clareza do seu dinheiro e planejar metas.",
  pro: "Para acompanhar tudo, sem limites.",
  private: "Com acompanhamento de um advisor.",
};

export const bankCountLabel = (count: number) => countLabel(count, "banco", "bancos");

const supportLabel = (plan: PlanDefinition) =>
  joinWithAnd(plan.support.map((channel) => SUPPORT_NAMES[channel]));

const historyLabel = ({ historyMonths }: PlanLimits) =>
  historyMonths === null
    ? "Histórico completo"
    : `Histórico de ${countLabel(historyMonths, "mês", "meses")}`;

const simulationsLabel = ({ simulationRunsPerMonth }: PlanLimits) =>
  simulationRunsPerMonth === null
    ? "Simulador sem limite"
    : `${countLabel(simulationRunsPerMonth, "simulação", "simulações")} por mês`;

const upToLabel = (limit: number | null) => (limit === null ? "Sem limite" : `Até ${limit}`);

const alertsLabel = ({ budgets, priceAlerts }: PlanLimits, budgetNoun: string) =>
  budgets === null || priceAlerts === null
    ? null
    : `Até ${budgets} ${budgetNoun} e ${priceAlerts} alertas de preço`;

/** O que o plano tem a mais que o anterior, para o card de "Planos". */
const HIGHLIGHTS: Record<PlanId, (plan: PlanDefinition) => string[]> = {
  basic: (plan) => [
    "Conta do banco pelo Open Finance, só leitura",
    "Lançamentos à mão ou pela IA, além do banco",
    budgetsAndAlertsLabel(plan.limits),
    `Até ${countLabel(plan.limits.maxGoals, "meta", "metas")}`,
    historyLabel(plan.limits),
    plan.limits.fullReports ? "Relatórios completos" : "Relatório do mês atual, sem exportação",
    simulationsLabel(plan.limits),
    `Suporte por ${supportLabel(plan)}`,
  ],
  plus: ({ limits }) => [
    "Tudo do Básico",
    budgetsAndAlertsLabel(limits),
    historyLabel(limits),
    `Relatórios com exportação em ${EXPORT_FORMATS}`,
    `${simulationsLabel(limits)}, até ${countLabel(limits.maxGoals, "meta", "metas")} e simulações salvas`,
    "Análise detalhada de cada investimento: cotação, desempenho e proventos",
  ],
  pro: (plan) => [
    "Tudo do Plus",
    budgetsAndAlertsLabel(plan.limits),
    `Até ${countLabel(plan.limits.maxGoals, "meta", "metas")}`,
    historyLabel(plan.limits),
    `Suporte por ${supportLabel(plan)}`,
  ],
  private: () => ["Tudo do Pro"],
};

const budgetsAndAlertsLabel = (limits: PlanLimits) =>
  alertsLabel(limits, "tetos de gasto") ?? "Tetos de gasto e alertas de preço sem limite";

export const planHighlights = (plan: PlanDefinition): string[] => HIGHLIGHTS[plan.id](plan);

export interface PlanFeatureText {
  label: string;
  isIncluded: boolean;
}

/** Todos os recursos, na mesma ordem em todos os planos: o texto do plano ou o que ele não tem. */
export function planFeatures(plan: PlanDefinition): PlanFeatureText[] {
  const { limits } = plan;
  const included = (label: string): PlanFeatureText => ({ label, isIncluded: true });
  const optional = (isIncluded: boolean, label: string, missingLabel = label) => ({
    label: isIncluded ? label : missingLabel,
    isIncluded,
  });
  const banks = limits.bankConnections;
  return [
    included(
      `${bankCountLabel(banks)} ${banks === 1 ? "conectado" : "conectados"} pelo Open Finance`,
    ),
    included("Lançar gastos e investimentos à mão ou pela IA"),
    included(`${limits.aiQuestionsPerMonth} perguntas por mês à IA`),
    included(alertsLabel(limits, "tetos") ?? "Tetos e alertas sem limite"),
    included(historyLabel(limits)),
    included(limits.fullReports ? "Relatórios completos" : "Relatório do mês atual"),
    included(simulationsLabel(limits)),
    optional(limits.exports, `Exportar em ${EXPORT_FORMATS}`, "Exportar relatórios"),
    included(`Até ${countLabel(limits.maxGoals, "meta", "metas")}`),
    optional(limits.savedSimulations, "Simulações salvas"),
    optional(limits.assetPage, "Análise detalhada de cada investimento"),
    optional(
      plan.support.includes("whatsapp"),
      `Suporte por ${supportLabel(plan)}`,
      "Suporte por WhatsApp",
    ),
  ];
}

const yesLabel = (isIncluded: boolean) => (isIncluded ? "Sim" : "—");

/** Linhas de "Comparar recursos": o recurso e o texto curto de cada plano. */
export const PLAN_COMPARISON: { feature: string; valueOf: (plan: PlanDefinition) => string }[] = [
  {
    feature: "Bancos pelo Open Finance",
    valueOf: ({ limits }) => String(limits.bankConnections),
  },
  { feature: "Lançar à mão ou pela IA", valueOf: () => "Sim" },
  { feature: "Perguntas ao Guará", valueOf: ({ limits }) => `${limits.aiQuestionsPerMonth}/mês` },
  { feature: "Tetos de gasto", valueOf: ({ limits }) => upToLabel(limits.budgets) },
  { feature: "Alertas de preço", valueOf: ({ limits }) => upToLabel(limits.priceAlerts) },
  {
    feature: "Histórico",
    valueOf: ({ limits }) =>
      limits.historyMonths === null ? "Completo" : countLabel(limits.historyMonths, "mês", "meses"),
  },
  {
    feature: "Relatórios",
    valueOf: ({ limits }) => (limits.fullReports ? "Completos" : "Só o mês atual"),
  },
  {
    feature: "Exportar relatórios",
    valueOf: ({ limits }) => (limits.exports ? EXPORT_FORMATS : "—"),
  },
  {
    feature: "Simulador",
    valueOf: ({ limits }) =>
      limits.simulationRunsPerMonth === null
        ? "Sem limite"
        : `${limits.simulationRunsPerMonth} por mês`,
  },
  { feature: "Metas", valueOf: ({ limits }) => upToLabel(limits.maxGoals) },
  { feature: "Simulações salvas", valueOf: ({ limits }) => yesLabel(limits.savedSimulations) },
  {
    feature: "Análise de cada investimento",
    valueOf: ({ limits }) => yesLabel(limits.assetPage),
  },
  { feature: "Suporte", valueOf: (plan) => capitalize(supportLabel(plan)) },
];
