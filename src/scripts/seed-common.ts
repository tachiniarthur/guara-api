import type { INestApplicationContext } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { validateEnvOrExit } from "@/bootstrap/validate-env";
import { AppConfig } from "@/config";
import { SeedModule } from "@/database/seeders/seed.module";

/* O que os dois scripts de seed (`seed.ts` e `seed-personas.ts`) têm em comum. */

export const LOCAL_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/** Senha das contas fictícias (local); `--password=` troca. */
export const SEED_PASSWORD = "guara-dev-123";

type Option = string | true | undefined;

/** Lê `--nome` (`true`) ou `--nome=valor`. */
function option(name: string, args: readonly string[] = process.argv.slice(2)): Option {
  const flag = `--${name}`;
  for (const arg of args) {
    if (arg === flag) return true;
    if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1);
  }
  return undefined;
}

export const hasFlag = (name: string): boolean => option(name) !== undefined;

export function textOption(name: string): string | undefined {
  const value = option(name);
  return typeof value === "string" ? value : undefined;
}

export interface SeedTarget {
  nodeEnv: string;
  /** As conexões por onde o seed lê e grava. */
  databaseUrls: readonly string[];
  /** O valor de `--allow-remote`. */
  allowRemote: string | undefined;
}

/**
 * Trava dos seeds: recusa produção e, num banco que não é o local, exige
 * `--allow-remote=<ref do projeto>`. O que conta é onde os dados são gravados (a conexão do
 * banco), não a `SUPABASE_URL`. Devolve se o banco é o local.
 */
export function assertSeedAllowed({ nodeEnv, databaseUrls, allowRemote }: SeedTarget): {
  isLocal: boolean;
} {
  if (nodeEnv === "production") throw new Error("seed recusado: NODE_ENV=production");
  const remote = databaseUrls
    .map((url) => new URL(url))
    .filter((url) => !LOCAL_HOSTS.has(url.hostname));
  for (const url of remote) {
    const ref = projectRefOf(url);
    if (!ref || allowRemote !== ref) {
      throw new Error(
        `o banco é remoto (${url.hostname}): confirme com --allow-remote=${ref ?? "<ref do projeto>"}`,
      );
    }
  }
  return { isLocal: remote.length === 0 };
}

/** O projeto do Supabase: vem no usuário do pooler (`postgres.<ref>`) ou no host direto. */
function projectRefOf(url: URL): string | undefined {
  const fromUser = decodeURIComponent(url.username).split(".")[1];
  return fromUser ?? /^db\.([a-z0-9]+)\.supabase\.co$/.exec(url.hostname)?.[1];
}

export interface SeedScriptContext {
  app: INestApplicationContext;
  isLocal: boolean;
}

/** Sobe a aplicação, confere a trava, roda o script e fecha; um erro encerra com código 1. */
export async function runSeedScript(
  script: (context: SeedScriptContext) => Promise<void>,
): Promise<void> {
  validateEnvOrExit();
  const app = await NestFactory.createApplicationContext(SeedModule, { logger: ["error", "warn"] });
  try {
    const config = app.get(AppConfig);
    const { isLocal } = assertSeedAllowed({
      nodeEnv: config.get("NODE_ENV"),
      databaseUrls: [config.get("DATABASE_URL"), config.get("DATABASE_SERVICE_URL")],
      allowRemote: textOption("allow-remote"),
    });
    await script({ app, isLocal });
  } finally {
    await app.close();
  }
}

/** Mostra só a mensagem do erro e encerra com código 1. */
export function exitWithError(error: unknown): never {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
