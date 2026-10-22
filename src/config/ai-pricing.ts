import type { ModelPricing } from "@/shared/ai";

/**
 * Preços da Anthropic em US$ por milhão de tokens, conferidos na documentação em 2026-10-22
 * (https://platform.claude.com/docs/en/about-claude/pricing). Escrita de cache = cache de 5
 * minutos, o `ephemeral` padrão. O custo de cada chamada vai para `ai_usage.cost_usd`; modelo
 * fora desta tabela grava custo `null`.
 *
 * Revise quando trocar `AI_ROUTER_MODEL` ou `AI_ASSISTANT_MODEL` ou quando a tabela mudar.
 */
export const AI_PRICES_CHECKED_ON = "2026-10-22";

export const AI_MODEL_PRICES: Record<string, ModelPricing> = {
  // Haiku 5.5 tem duas faixas pelo tamanho do prompt (entrada + cache lido e escrito).
  "claude-haiku-5-5": {
    tiers: [
      {
        upToPromptTokens: 100_000,
        input: "0.10",
        cacheWrite: "0.125",
        cacheRead: "0.01",
        output: "0.50",
      },
      {
        upToPromptTokens: null,
        input: "0.50",
        cacheWrite: "0.625",
        cacheRead: "0.05",
        output: "2.50",
      },
    ],
  },
  "claude-sonnet-5-5": {
    tiers: [
      { upToPromptTokens: null, input: "2", cacheWrite: "2.50", cacheRead: "0.10", output: "10" },
    ],
  },
  "claude-opus-5-5": {
    tiers: [
      { upToPromptTokens: null, input: "4", cacheWrite: "5", cacheRead: "0.20", output: "20" },
    ],
  },
};
