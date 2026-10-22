/**
 * Teste manual com a Anthropic de verdade (custa dinheiro). Nunca roda no `test` nem no
 * `test:e2e`: só com `pnpm test:ai-manual`, `AI_MANUAL_TEST=1` e a chave no `.env`.
 * @type {import("jest").Config}
 */
module.exports = {
  ...require("./jest.e2e.config.js"),
  displayName: "ai-manual",
  testMatch: ["<rootDir>/test/manual/**/*.manual-spec.ts"],
  testTimeout: 180000,
};
