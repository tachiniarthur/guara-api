/** @type {import("jest").Config} */
module.exports = {
  displayName: "unit",
  rootDir: __dirname,
  testEnvironment: "node",
  moduleFileExtensions: ["ts", "js", "json"],
  // jose é só ESM: o swc converte para CommonJS dentro do Jest.
  transform: { "^.+\\.(t|j)s$": ["@swc/jest"] },
  transformIgnorePatterns: ["/node_modules/(?!(\\.pnpm/)?jose)"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  testMatch: ["<rootDir>/src/**/*.spec.ts"],
  passWithNoTests: true,
};
