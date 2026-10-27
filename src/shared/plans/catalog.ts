import { addMonthsToDayKey } from "../dates";
import { SPECIALIST_IDS, type SpecialistId } from "../ai/assistants";

/**
 * Planos do Guará (decisão de produto de 27/10/2026, E18). Todos são pagos: sem assinatura
 * ativa, o usuário só vê o perfil, os planos e a exclusão da conta. O Private (plano 4) fica
 * fora do lançamento: está no catálogo, mas não pode ser assinado.
 */
export const PLAN_IDS = ["basic", "plus", "pro", "private"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const SUPPORT_CHANNELS = ["email", "whatsapp", "advisor"] as const;
export type SupportChannel = (typeof SUPPORT_CHANNELS)[number];

/** O que cada plano libera. `null` = sem limite. */
export interface PlanLimits {
  /** Conexões com bancos pela Malvo (cada uma é um consentimento pago). */
  bankConnections: number;
  /**
   * Assistentes à escolha, contando a Capivara (dúvidas gerais, decisão de 27/10/2026); `null` =
   * todos. Os números ainda são PROVISÓRIOS.
   */
  specialists: number | null;
  /** Perguntas ao chat no mês (recomeça no dia 1). */
  aiQuestionsPerMonth: number;
  budgets: number | null;
  priceAlerts: number | null;
  /** Meses de lançamentos visíveis, contando o atual; `null` = completo. */
  historyMonths: number | null;
  /** `false`: o relatório de gastos só do mês atual. */
  fullReports: boolean;
  /** Exportação em PDF, Excel e CSV (a cópia completa dos dados, da LGPD, vale para todos). */
  exports: boolean;
  /** Simulações calculadas no mês. */
  simulationRunsPerMonth: number | null;
  /** Metas e salvar simulações. */
  goals: boolean;
  /** Página do ativo (detalhe e histórico de cotação). */
  assetPage: boolean;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  /** Preço mensal; `null` = sob consulta. */
  monthlyPriceCents: number | null;
  /** Pode ser assinado agora. */
  available: boolean;
  support: SupportChannel[];
  limits: PlanLimits;
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  basic: {
    id: "basic",
    name: "Básico",
    monthlyPriceCents: 1590,
    available: true,
    support: ["email"],
    limits: {
      bankConnections: 1,
      specialists: 2,
      aiQuestionsPerMonth: 20,
      budgets: 2,
      priceAlerts: 2,
      historyMonths: 3,
      fullReports: false,
      exports: false,
      simulationRunsPerMonth: 1,
      goals: false,
      assetPage: false,
    },
  },
  plus: {
    id: "plus",
    name: "Plus",
    monthlyPriceCents: 3990,
    available: true,
    support: ["email"],
    limits: {
      bankConnections: 4,
      specialists: 5,
      aiQuestionsPerMonth: 40,
      budgets: 4,
      priceAlerts: 4,
      historyMonths: 12,
      fullReports: true,
      exports: true,
      simulationRunsPerMonth: null,
      goals: true,
      assetPage: true,
    },
  },
  pro: {
    id: "pro",
    name: "Pro",
    monthlyPriceCents: 6990,
    available: true,
    support: ["email", "whatsapp"],
    limits: {
      bankConnections: 6,
      specialists: null,
      aiQuestionsPerMonth: 70,
      budgets: null,
      priceAlerts: null,
      historyMonths: null,
      fullReports: true,
      exports: true,
      simulationRunsPerMonth: null,
      goals: true,
      assetPage: true,
    },
  },
  private: {
    id: "private",
    name: "Private",
    monthlyPriceCents: null,
    available: false,
    support: ["email", "whatsapp", "advisor"],
    limits: {
      bankConnections: 10,
      specialists: null,
      // A definir antes do lançamento do plano; igual ao Pro até lá.
      aiQuestionsPerMonth: 70,
      budgets: null,
      priceAlerts: null,
      historyMonths: null,
      fullReports: true,
      exports: true,
      simulationRunsPerMonth: null,
      goals: true,
      assetPage: true,
    },
  },
};

/** Planos que podem ser assinados, do mais barato ao mais caro. */
export const AVAILABLE_PLANS: PlanDefinition[] = PLAN_IDS.map((id) => PLANS[id]).filter(
  (plan) => plan.available,
);

/** Primeiro mês (`YYYY-MM`) que o plano mostra; `null` = histórico completo. */
export function historyStartMonth(limits: PlanLimits, currentMonth: string): string | null {
  if (limits.historyMonths === null) return null;
  return addMonthsToDayKey(`${currentMonth}-01`, -(limits.historyMonths - 1)).slice(0, 7);
}

/**
 * Por que o plano não mostra o mês (`YYYY-MM`): `reports` (só o mês atual), `history` (antes do
 * histórico do plano) ou `null` se mostra. Meses futuros passam (vêm vazios).
 */
export function blockedMonthReason(
  limits: PlanLimits,
  month: string,
  currentMonth: string,
): "reports" | "history" | null {
  if (month >= currentMonth) return null;
  if (!limits.fullReports) return "reports";
  const start = historyStartMonth(limits, currentMonth);
  return start !== null && month < start ? "history" : null;
}

/**
 * Os assistentes do usuário (a Capivara conta): todos, se o plano não limita; senão os
 * escolhidos (na ordem em que foram escolhidos), até o limite do plano. Escolhas além do limite (depois
 * de mudar para um plano menor) ficam guardadas, mas não valem.
 */
export function activeSpecialists(limits: PlanLimits, chosen: SpecialistId[]): SpecialistId[] {
  if (limits.specialists === null) return [...SPECIALIST_IDS];
  const valid = chosen.filter((id) => (SPECIALIST_IDS as readonly string[]).includes(id));
  return [...new Set(valid)].slice(0, limits.specialists);
}
