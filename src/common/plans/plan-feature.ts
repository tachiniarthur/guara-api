/**
 * Recursos limitados por plano (E18). O nome é estável: vai em `details.feature` do erro
 * `PLAN_LIMIT_REACHED` e o front decide o texto e a oferta de troca de plano por ele.
 */
export const PlanFeature = {
  /** O chat com os assistentes (todos os planos têm). */
  AI_ASSISTANT: "ai_assistant",
  /** Perguntas ao chat no mês. */
  AI_QUESTIONS: "ai_questions",
  /** Assistentes especializados escolhidos, além da Capivara. */
  ASSISTANTS: "assistants",
  OPEN_FINANCE_CONNECTIONS: "open_finance_connections",
  BUDGETS: "budgets",
  PRICE_ALERTS: "price_alerts",
  /** Meses de lançamentos e de relatório que o plano mostra. */
  HISTORY: "history",
  /** Relatório de meses anteriores (o Básico só tem o mês atual). */
  REPORTS: "reports",
  /** Exportação em PDF e CSV. */
  EXPORTS: "exports",
  /** Simulações calculadas no mês. */
  SIMULATION_RUNS: "simulation_runs",
  GOALS: "goals",
  SAVED_SIMULATIONS: "saved_simulations",
  /** Página do ativo (detalhe e histórico de cotação). */
  ASSET_PAGE: "asset_page",
} as const;
export type PlanFeature = (typeof PlanFeature)[keyof typeof PlanFeature];
