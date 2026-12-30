import {
  createAuthUser,
  deleteAllAuthUsers,
  deleteAuthUser,
  findAuthUserId,
  listAuthUsers,
} from "@/database/seeders/auth-users";
import { PERSONAS, type Persona, findPersona } from "@/database/seeders/data/personas";
import { runSeeders } from "@/database/seeders/run-seeders";
import { ServiceDatabase } from "@/infra/database";
import {
  exitWithError,
  hasFlag,
  runSeedScript,
  SEED_PASSWORD,
  type SeedScriptContext,
  textOption,
} from "./seed-common";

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
 * Num banco que não é o local, exige `--password=` e `--allow-remote=<ref do projeto>` (o trecho
 * depois de `postgres.` no usuário da `DATABASE_URL`) e, para apagar contas, `--wipe-all-users`
 * com `--confirm-wipe=<número de contas>`.
 * Recusa rodar com NODE_ENV=production.
 */

/** A senha padrão está no repositório: num banco que outros alcançam, é preciso escolher uma. */
function passwordFor({ isLocal }: SeedScriptContext): string {
  const password = textOption("password") ?? (isLocal ? SEED_PASSWORD : undefined);
  if (!password) throw new Error("num banco remoto, informe a senha das contas: --password=");
  return password;
}

function pickPersonas(): Persona[] {
  const only = textOption("only");
  if (!only) return [...PERSONAS];
  return only.split(",").map((key) => {
    const persona = findPersona(key.trim());
    if (!persona) throw new Error(`persona desconhecida: ${key} (veja --list)`);
    return persona;
  });
}

function listPersonas(): void {
  for (const { key, email, plan, banking, name, story } of PERSONAS) {
    const months = banking ? `${banking.months} meses` : "sem bancos";
    console.log(
      `${key.padEnd(8)} ${email.padEnd(28)} ${plan.padEnd(6)} ${months.padEnd(11)} ${name}`,
    );
    console.log(`         ${story}`);
  }
}

async function wipeAllUsers({ app, isLocal }: SeedScriptContext): Promise<void> {
  const { db } = app.get(ServiceDatabase);
  const existing = await listAuthUsers(db);
  // Num comando recuperado do histórico, o número de contas já não é o mesmo.
  if (!isLocal && textOption("confirm-wipe") !== String(existing.length)) {
    throw new Error(
      `o banco remoto tem ${existing.length} contas; para apagar todas, use --confirm-wipe=${existing.length}`,
    );
  }
  console.log(`apagando TODAS as ${existing.length} contas do banco:`);
  for (const user of existing) console.log(`  - ${user.email ?? user.id} (${user.createdAt})`);
  const removed = await deleteAllAuthUsers(db);
  console.log(`${removed} contas apagadas (com os dados delas, em cascata)`);
}

/** Cria a conta da persona (com `--reset`, apagando antes a que existir) e grava os dados dela. */
async function seedPersona(
  { app, isLocal }: SeedScriptContext,
  persona: Persona,
  password: string,
): Promise<void> {
  const db = app.get(ServiceDatabase).db;
  if (await findAuthUserId(db, persona.email)) {
    if (!hasFlag("reset") && !hasFlag("wipe-all-users")) {
      throw new Error(`${persona.email} já existe; use --reset para apagar e recriar`);
    }
    await deleteAuthUser(db, persona.email);
  }
  const userId = await createAuthUser(db, { email: persona.email, password, name: persona.name });
  console.log(`${persona.name} <${persona.email}> (${userId})`);
  await runSeeders(app, {
    userId,
    seed: persona.seed,
    persona,
    // O CPF é cifrado com a ENCRYPTION_KEY daqui: só serve para a API que usa a mesma chave.
    withCpf: isLocal && !hasFlag("no-cpf"),
    log: (message) => console.log(`  ${message}`),
  });
}

async function main(): Promise<void> {
  if (hasFlag("list")) return listPersonas();
  await runSeedScript(async (context) => {
    const password = passwordFor(context);
    const personas = pickPersonas();
    if (hasFlag("wipe-all-users")) await wipeAllUsers(context);
    for (const persona of personas) await seedPersona(context, persona, password);
    console.log(`pronto: ${personas.length} personas`);
  });
}

void main().catch(exitWithError);
