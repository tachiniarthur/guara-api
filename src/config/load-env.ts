import { existsSync } from "node:fs";
import { resolve } from "node:path";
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

/** Carrega o `.env` da raiz (se existir) sem sobrescrever o que já veio do ambiente. */
export function loadEnv(): Env {
  const file = resolve(process.cwd(), ".env");
  if (process.env.NODE_ENV !== "production" && existsSync(file)) {
    process.loadEnvFile(file);
  }
  return parseEnv(process.env);
}
