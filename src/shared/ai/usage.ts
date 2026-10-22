/**
 * Uso de tokens de uma chamada ao modelo: quanto conta no teto diário e quanto custa, pela
 * tabela de preços recebida (em `config/ai-pricing.ts`). TS puro, sem Nest.
 */
import { Decimal, dec } from "../finance";

export interface TokenUsage {
  inputTokens: number;
  /** Tokens gravados no cache nesta chamada (cobrados acima da entrada normal). */
  cacheCreationInputTokens: number;
  /** Tokens lidos do cache (cobrados a uma fração da entrada). */
  cacheReadInputTokens: number;
  outputTokens: number;
}

/** Preços em US$ por milhão de tokens, como texto decimal. */
export interface PriceTier {
  /** Vale até este total de tokens de entrada no prompt (inclusive); `null` = sem teto. */
  upToPromptTokens: number | null;
  input: string;
  /** Escrita no cache de 5 minutos (o `ephemeral` padrão). */
  cacheWrite: string;
  cacheRead: string;
  output: string;
}

export interface ModelPricing {
  /** Em ordem crescente de `upToPromptTokens`; o último tem `null`. */
  tiers: PriceTier[];
}

const MILLION = new Decimal(1_000_000);

/**
 * Tokens que contam no teto diário: entrada, escrita de cache e saída. A leitura de cache fica
 * de fora: custa um décimo da entrada e cresce com o histórico de toda conversa longa.
 */
export function countedTokens(usage: TokenUsage): number {
  return usage.inputTokens + usage.cacheCreationInputTokens + usage.outputTokens;
}

/** Tabela do modelo: o id exato ou o mais longo que é prefixo (ids com sufixo de data). */
export function findPricing(
  prices: Record<string, ModelPricing>,
  model: string,
): ModelPricing | null {
  if (prices[model]) return prices[model];
  const prefix = Object.keys(prices)
    .filter((id) => model.startsWith(id))
    .sort((a, b) => b.length - a.length)[0];
  return prefix ? prices[prefix]! : null;
}

/**
 * Custo em US$ com 8 casas, como texto; `null` se o modelo não está na tabela (a API não
 * inventa preço). A faixa é escolhida pelo tamanho do prompt: entrada + cache lido e escrito.
 */
export function costUsd(usage: TokenUsage, pricing: ModelPricing | null): string | null {
  if (!pricing) return null;
  const promptTokens =
    usage.inputTokens + usage.cacheCreationInputTokens + usage.cacheReadInputTokens;
  const tier =
    pricing.tiers.find((t) => t.upToPromptTokens === null || promptTokens <= t.upToPromptTokens) ??
    pricing.tiers.at(-1)!;
  return dec(usage.inputTokens)
    .times(tier.input)
    .plus(dec(usage.cacheCreationInputTokens).times(tier.cacheWrite))
    .plus(dec(usage.cacheReadInputTokens).times(tier.cacheRead))
    .plus(dec(usage.outputTokens).times(tier.output))
    .dividedBy(MILLION)
    .toDecimalPlaces(8, Decimal.ROUND_HALF_EVEN)
    .toFixed(8);
}

/**
 * Estimativa grosseira de tokens de um texto, para o histórico e para a saída de uma resposta
 * interrompida (sem o `usage` final). Três caracteres por token: erra para mais em português.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}
