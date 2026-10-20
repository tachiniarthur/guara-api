import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv as parseDotenv } from "node:util";
import { envSchema, type Env } from "./env.schema";

export class InvalidEnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Variáveis de ambiente inválidas:\n${issues.map((issue) => `  - ${issue}`).join("\n")}`);
    this.name = "InvalidEnvError";
  }
}

/** Valida as variáveis. Lança InvalidEnvError listando todas as que faltam ou estão erradas. */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new InvalidEnvError(
      result.error.issues.map((issue) => `${issue.path.join(".") || "(raiz)"}: ${issue.message}`),
    );
  }
  return result.data;
}

/** Aplica um arquivo `.env` em `process.env` sem sobrescrever o que já veio do ambiente. */
export function applyDotenvFile(file: string): void {
  if (!existsSync(file)) return;
  for (const [key, value] of Object.entries(parseDotenv(readFileSync(file, "utf8")))) {
    process.env[key] ??= value;
  }
}

/** Carrega o `.env` da raiz (fora de produção) e valida. */
export function loadEnv(): Env {
  if (process.env.NODE_ENV !== "production") {
    applyDotenvFile(resolve(process.cwd(), ".env"));
  }
  return parseEnv(process.env);
}
