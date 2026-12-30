import { addMonthsToDayKey } from "../dates";

/**
 * Planos do Guará (decisão de produto de 27/10/2026, E18; preços, anual com 10% e limites do Plus
 * revistos em 28/10/2026). Fonte única de preços e limites. Todos são pagos: sem assinatura
 * ativa, o usuário só vê o perfil, os planos e a exclusão da conta. O Private (plano 4) fica
 * fora do lançamento: está no catálogo, mas não pode ser assinado.
 */
export const PLAN_IDS = ["basic", "plus", "pro", "private"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

/** Os que podem ser assinados, do mais barato ao mais caro. */
export const SELLABLE_PLAN_IDS = ["basic", "plus", "pro"] as const satisfies readonly PlanId[];
export type SellablePlanId = (typeof SELLABLE_PLAN_IDS)[number];

export const SUPPORT_CHANNELS = ["email", "whatsapp", "advisor"] as const;

/** Períodos de cobrança: todo plano tem mensal e anual (decisão de 28/10/2026). */
export const BILLING_PERIODS = ["monthly", "annual"] as const;
export type BillingPeriod = (typeof BILLING_PERIODS)[number];

/**
 * Desconto do anual, em pontos percentuais. O anual de cada plano é guardado explícito no
 * catálogo e o teste confere que bate com mensal × 12 × (100 − desconto) / 100.
 */
export const ANNUAL_DISCOUNT_PERCENT = 10;
export type SupportChannel = (typeof SUPPORT_CHANNELS)[number];

/** O que cada plano libera. `null` = sem limite. */
export interface PlanLimits {
  /** Conexões com bancos pela Malvo (cada uma é um consentimento pago). */
  bankConnections: number;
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
  /** Metas (vale `maxGoals > 0`; mantido para quem já lê o campo). */
  goals: boolean;
  /** Metas ao mesmo tempo (decisão de produto de 17/11/2026: 2, 4 e 8). */
  maxGoals: number;
  /** Salvar simulações. */
  savedSimulations: boolean;
  /** Página do ativo (detalhe e histórico de cotação). */
  assetPage: boolean;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  /** Preço mensal; `null` = sob consulta. */
  monthlyPriceCents: number | null;
  /** Total cobrado no anual (com o desconto); `null` = sob consulta. */
  annualPriceCents: number | null;
  /** Pode ser assinado agora. */
  available: boolean;
  support: SupportChannel[];
  limits: PlanLimits;
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  basic: {
    id: "basic",
    name: "Básico",
    monthlyPriceCents: 1790,
    annualPriceCents: 19332,
    available: true,
    support: ["email"],
    limits: {
      bankConnections: 1,
      aiQuestionsPerMonth: 20,
      budgets: 2,
      priceAlerts: 2,
      historyMonths: 3,
      fullReports: false,
      exports: false,
      simulationRunsPerMonth: 1,
      goals: true,
      maxGoals: 2,
      savedSimulations: false,
      assetPage: false,
    },
  },
  plus: {
    id: "plus",
    name: "Plus",
    monthlyPriceCents: 4390,
    annualPriceCents: 47412,
    available: true,
    support: ["email"],
    limits: {
      bankConnections: 4,
      aiQuestionsPerMonth: 40,
      budgets: 6,
      priceAlerts: 6,
      historyMonths: 12,
      fullReports: true,
      exports: true,
      simulationRunsPerMonth: null,
      goals: true,
      maxGoals: 4,
      savedSimulations: true,
      assetPage: true,
    },
  },
  pro: {
    id: "pro",
    name: "Pro",
    monthlyPriceCents: 7690,
    annualPriceCents: 83052,
    available: true,
    support: ["email", "whatsapp"],
    limits: {
      bankConnections: 6,
      aiQuestionsPerMonth: 70,
      budgets: null,
      priceAlerts: null,
      historyMonths: null,
      fullReports: true,
      exports: true,
      simulationRunsPerMonth: null,
      goals: true,
      maxGoals: 8,
      savedSimulations: true,
      assetPage: true,
    },
  },
  private: {
    id: "private",
    name: "Private",
    monthlyPriceCents: null,
    annualPriceCents: null,
    available: false,
    support: ["email", "whatsapp", "advisor"],
    limits: {
      bankConnections: 10,
      // A definir antes do lançamento do plano; igual ao Pro até lá.
      aiQuestionsPerMonth: 70,
      budgets: null,
      priceAlerts: null,
      historyMonths: null,
      fullReports: true,
      exports: true,
      simulationRunsPerMonth: null,
      goals: true,
      maxGoals: 8,
      savedSimulations: true,
      assetPage: true,
    },
  },
};

export type SellablePlan = PlanDefinition & { id: SellablePlanId };

/** Planos que podem ser assinados, do mais barato ao mais caro. */
export const AVAILABLE_PLANS: SellablePlan[] = SELLABLE_PLAN_IDS.map((id) => ({
  ...PLANS[id],
  id,
}));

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

/** Preço anual pela regra: mensal × 12 × (100 − desconto) / 100, em centavos inteiros. */
export function annualFromMonthly(
  monthlyCents: number,
  discountPercent = ANNUAL_DISCOUNT_PERCENT,
): number {
  return Math.round((monthlyCents * 12 * (100 - discountPercent)) / 100);
}

export interface PlanPricing {
  monthly: { priceCents: number };
  annual: {
    /** Total cobrado no ano. */
    totalCents: number;
    /** O total dividido por 12 (o "por mês" do anual). */
    perMonthCents: number;
    /** Quanto economiza no ano contra 12 mensais. */
    savingsCents: number;
    discountPercent: number;
  };
}

/** As duas formas de pagar o plano; `null` para o sob consulta. */
export function planPricing(plan: PlanDefinition): PlanPricing | null {
  if (plan.monthlyPriceCents === null || plan.annualPriceCents === null) return null;
  return {
    monthly: { priceCents: plan.monthlyPriceCents },
    annual: {
      totalCents: plan.annualPriceCents,
      perMonthCents: Math.round(plan.annualPriceCents / 12),
      savingsCents: plan.monthlyPriceCents * 12 - plan.annualPriceCents,
      discountPercent: ANNUAL_DISCOUNT_PERCENT,
    },
  };
}
