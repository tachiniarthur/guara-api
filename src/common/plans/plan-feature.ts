/**
 * Recursos que podem ser limitados por plano. Os planos ainda não estão definidos: a lista
 * cresce conforme os módulos forem criados (o nome é estável, vira chave no banco e no front).
 */
export const PlanFeature = {
  AI_ASSISTANT: "ai_assistant",
  OPEN_FINANCE_CONNECTIONS: "open_finance_connections",
  PRICE_ALERTS: "price_alerts",
} as const;
export type PlanFeature = (typeof PlanFeature)[keyof typeof PlanFeature];
