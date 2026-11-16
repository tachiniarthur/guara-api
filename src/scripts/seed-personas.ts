import { NestFactory } from "@nestjs/core";
import { validateEnvOrExit } from "@/bootstrap/validate-env";
import { AppConfig } from "@/config";
import {
  createAuthUser,
  deleteAllAuthUsers,
  deleteAuthUser,
  findAuthUserId,
  listAuthUsers,
} from "@/database/seeders/auth-users";
import {
  PERSONAS,
  PERSONA_PASSWORD,
  type Persona,
  findPersona,
} from "@/database/seeders/data/personas";
import { runSeeders } from "@/database/seeders/run-seeders";
import { SeedModule } from "@/database/seeders/seed.module";
import { ServiceDatabase } from "@/infra/database";

/**
 * `pnpm db:seed:personas`: cria usuários fictícios, cada um com a sua renda, gastos, carteira,
 * plano e tempo de histórico (`src/database/seeders/data/personas.ts`), para ver o app de vários
 * ângulos. Tudo inventado; a senha de todos é a mesma (`guara-dev-123`, ou `--password=`).
 *
 *   pnpm db:seed:personas --list                        as personas
 *   pnpm db:seed:personas                               cria todas (recusa se uma já existe)
 *   pnpm db:seed:personas --reset                       apaga as contas das personas e recria
 *   pnpm db:seed:personas --only=marina,rafael          só algumas
 *   pnpm db:seed:personas --wipe-all-users --reset      APAGA TODAS AS CONTAS do banco antes
 *
 * Num banco que não é o local, exige `--allow-remote=<ref do projeto>` (o trecho depois de
 * `postgres.` no usuário da `DATABASE_URL`) e, para apagar contas, `--wipe-all-users`.
 * Recusa rodar com NODE_ENV=production.
 */

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function option(name: string): string | true | undefined {
  const prefix = `--${name}`;
  for (const arg of process.argv.slice(2)) {
    if (arg === prefix) return true;
    if (arg.startsWith(`${prefix}=`)) return arg.slice(prefix.length + 1);
  }
  return undefined;
}

const text = (name: string): string | undefined => {
  const value = option(name);
  return typeof value === "string" ? value : undefined;
};

function pickPersonas(): Persona[] {
  const only = text("only");
  if (!only) return [...PERSONAS];
  return only.split(",").map((key) => {
    const persona = findPersona(key.trim());
    if (!persona) throw new Error(`persona desconhecida: ${key} (veja --list)`);
    return persona;
  });
}

async function main(): Promise<void> {
  if (option("list")) {
    for (const p of PERSONAS) {
      const months = p.banking ? `${p.banking.months} meses` : "sem bancos";
      console.log(
        `${p.key.padEnd(8)} ${p.email.padEnd(28)} ${p.plan.padEnd(6)} ${months.padEnd(11)} ${p.name}`,
      );
      console.log(`         ${p.story}`);
    }
    return;
  }
  validateEnvOrExit();
  const app = await NestFactory.createApplicationContext(SeedModule, {
    logger: ["error", "warn"],
  });
  try {
    const config = app.get(AppConfig);
    if (config.get("NODE_ENV") === "production") {
      throw new Error("seed recusado: NODE_ENV=production");
    }
    const databaseUrl = new URL(config.get("DATABASE_URL"));
    const local = LOCAL_HOSTS.has(databaseUrl.hostname);
    if (!local) {
      const ref = decodeURIComponent(databaseUrl.username).split(".")[1] ?? "";
      if (!ref || text("allow-remote") !== ref) {
        throw new Error(
          `o banco é remoto (${databaseUrl.hostname}): confirme com --allow-remote=${ref || "<ref do projeto>"}`,
        );
      }
    }
    const db = app.get(ServiceDatabase).db;
    const password = text("password") ?? PERSONA_PASSWORD;
    const personas = pickPersonas();

    if (option("wipe-all-users")) {
      const existing = await listAuthUsers(db);
      console.log(`apagando TODAS as ${existing.length} contas do banco:`);
      for (const user of existing) console.log(`  - ${user.email ?? user.id} (${user.createdAt})`);
      const removed = await deleteAllAuthUsers(db);
      console.log(`${removed} contas apagadas (com os dados delas, em cascata)`);
    }

    for (const persona of personas) {
      const existing = await findAuthUserId(db, persona.email);
      if (existing) {
        if (!option("reset") && !option("wipe-all-users")) {
          throw new Error(`${persona.email} já existe; use --reset para apagar e recriar`);
        }
        await deleteAuthUser(db, persona.email);
      }
      const userId = await createAuthUser(db, {
        email: persona.email,
        password,
        name: persona.name,
      });
      console.log(`${persona.name} <${persona.email}> (${userId})`);
      await runSeeders(app, {
        userId,
        seed: persona.seed,
        persona,
        // O CPF é cifrado com a ENCRYPTION_KEY daqui: só serve para a API que usa a mesma chave.
        withCpf: local && option("no-cpf") !== true,
        log: (message) => console.log(`  ${message}`),
      });
    }
    console.log(`pronto: ${personas.length} personas, senha ${password}`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
