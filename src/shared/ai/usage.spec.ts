import { type ModelPricing, costUsd, countedTokens, estimateTokens, findPricing } from "./usage";

const haiku: ModelPricing = {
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
};
const usage = {
  inputTokens: 1_000,
  cacheCreationInputTokens: 2_000,
  cacheReadInputTokens: 10_000,
  outputTokens: 500,
};

describe("uso e custo do modelo", () => {
  it("conta entrada, escrita de cache e saída no teto; a leitura de cache fica de fora", () => {
    expect(countedTokens(usage)).toBe(3_500);
  });

  it("custo pela faixa do tamanho do prompt", () => {
    // (1000 × 0,10 + 2000 × 0,125 + 10000 × 0,01 + 500 × 0,50) / 1e6 = 0,0007.
    expect(costUsd(usage, haiku)).toBe("0.00070000");
    // 120 mil tokens de prompt (a leitura de cache conta): faixa de cima.
    const long = { ...usage, cacheReadInputTokens: 117_000 };
    // (1000 × 0,50 + 2000 × 0,625 + 117000 × 0,05 + 500 × 2,50) / 1e6 = 0,00885.
    expect(costUsd(long, haiku)).toBe("0.00885000");
  });

  it("modelo fora da tabela: custo null, não inventado; id com sufixo acha a tabela", () => {
    const prices = { "claude-haiku-5-5": haiku };
    expect(findPricing(prices, "claude-haiku-5-5-20261001")).toBe(haiku);
    expect(findPricing(prices, "outro-modelo")).toBeNull();
    expect(costUsd(usage, null)).toBeNull();
  });

  it("estimativa de tokens: 3 caracteres por token, para cima", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abcd")).toBe(2);
  });
});
