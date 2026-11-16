import { GUARA_PROMPT } from "./prompts";

export interface AssistantDefinition {
  name: string;
  /** Tools do `ToolRegistry` que ele pode usar. */
  tools: string[];
  /** Prompt de sistema completo. */
  system: string;
}

/**
 * O Lobo Guará, o único assistente do chat: responde tudo, com as tools de todos os módulos.
 * Texto em `./prompts` (PROVISÓRIO).
 */
export const GUARA: AssistantDefinition = {
  name: "Lobo Guará",
  tools: [
    "get_spending_summary",
    "list_budgets",
    "list_subscriptions",
    "search_transactions",
    "list_unusual_transactions",
    "get_portfolio_summary",
    "list_positions",
    "get_quotes",
    "list_simulations",
    "run_simulation",
    "list_goals",
    "list_price_alerts",
  ],
  system: GUARA_PROMPT,
};
