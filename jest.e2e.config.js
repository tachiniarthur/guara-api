/** @type {import("jest").Config} */
module.exports = {
  displayName: "e2e",
  rootDir: __dirname,
  testEnvironment: "node",
  moduleFileExtensions: ["ts", "js", "json"],
  transform: { "^.+\\.(t|j)s$": ["@swc/jest"] },
  transformIgnorePatterns: ["/node_modules/(?!(\\.pnpm/)?jose)"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  testMatch: ["<rootDir>/test/**/*.e2e-spec.ts"],
  setupFiles: ["<rootDir>/test/setup-env.ts"],
  maxWorkers: 1,
  testTimeout: 30000,
};
