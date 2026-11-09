/**
 * Contratos com serviços externos de verdade (rede). Nunca roda no `test` nem no `test:e2e`:
 * só com `pnpm test:contract` e a variável de cada teste (ex.: `TWELVE_DATA_CONTRACT=1`).
 * @type {import("jest").Config}
 */
module.exports = {
  displayName: "contract",
  rootDir: __dirname,
  testEnvironment: "node",
  moduleFileExtensions: ["ts", "js", "json"],
  transform: { "^.+\\.(t|j)s$": ["@swc/jest"] },
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  testMatch: ["<rootDir>/test/contract/**/*.contract-spec.ts"],
  testTimeout: 30000,
};
