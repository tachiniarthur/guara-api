import type { AssistantId } from "@/shared/ai";
import {
  CAPIVARA_PROMPT,
  CARAMELO_PROMPT,
  GUARA_PROMPT,
  ONCA_PROMPT,
  PACU_PROMPT,
  QUERO_QUERO_PROMPT,
  SHARED_RULES,
  TAMANDUA_PROMPT,
} from "./prompts";

export interface AssistantDefinition {
  id: AssistantId;
  name: string;
  /** Uma linha para a tela de assistentes. */
  role: string;
  /** `router`: modelo menor (`AI_ROUTER_MODEL`); `assistant`: `AI_ASSISTANT_MODEL`. */
  tier: "router" | "assistant";
  /** Tools do `ToolRegistry` que ele pode usar. */
  tools: string[];
  /** Prompt de sistema completo (regras comuns + personalidade). */
  system: string;
  /** Texto fixo de quem ainda não está disponível; `null` se está. Sem chamada ao modelo. */
  unavailable: string | null;
}

const system = (personality: string) => `${SHARED_RULES}\n\n${personality}`;

/**
 * O chat do Guará (quem encaminha) e os seis assistentes. Textos em `./prompts` (PROVISÓRIOS).
 */
export const ASSISTANTS: Record<AssistantId, AssistantDefinition> = {
  guara: {
    id: "guara",
    name: "Guará",
    role: "Encaminha sua pergunta para o assistente certo",
    tier: "router",
    tools: [],
    system: system(GUARA_PROMPT),
    unavailable: null,
  },
  capivara: {
    id: "capivara",
    name: "Capivara",
    role: "Dúvidas gerais",
    tier: "assistant",
    tools: ["get_spending_summary", "get_portfolio_summary"],
    system: system(CAPIVARA_PROMPT),
    unavailable: null,
  },
  pacu: {
    id: "pacu",
    name: "Pacu",
    role: "Investimentos e simulações",
    tier: "assistant",
    tools: [
      "get_portfolio_summary",
      "list_positions",
      "get_quotes",
      "list_simulations",
      "run_simulation",
    ],
    system: system(PACU_PROMPT),
    unavailable: null,
  },
  caramelo: {
    id: "caramelo",
    name: "Caramelo",
    role: "Alertas de preço",
    tier: "assistant",
    tools: ["list_price_alerts", "get_quotes"],
    system: system(CARAMELO_PROMPT),
    unavailable: null,
  },
  onca: {
    id: "onca",
    name: "Onça",
    role: "Metas e objetivos",
    tier: "assistant",
    tools: ["list_goals", "list_simulations", "run_simulation"],
    system: system(ONCA_PROMPT),
    unavailable: null,
  },
  tamandua: {
    id: "tamandua",
    name: "Tamanduá",
    role: "Gastos e orçamento",
    tier: "assistant",
    tools: ["get_spending_summary", "list_budgets", "list_subscriptions", "search_transactions"],
    system: system(TAMANDUA_PROMPT),
    unavailable: null,
  },
  "quero-quero": {
    id: "quero-quero",
    name: "Quero-quero",
    role: "Gastos fora do padrão",
    tier: "assistant",
    tools: ["list_unusual_transactions", "search_transactions"],
    system: system(QUERO_QUERO_PROMPT),
    unavailable: null,
  },
};
