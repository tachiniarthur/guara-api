import { createAuthUser, findAuthUserId } from "@/database/seeders/auth-users";
import { DATABASE_SEEDERS, findSeeder } from "@/database/seeders/database.seeder";
import { runSeeders } from "@/database/seeders/run-seeders";
import type { Seeder } from "@/database/seeders/seeder";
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
 * `pnpm db:seed`: preenche o banco com os dados fictícios dos seeders (`src/database/seeders`),
 * no estilo do `php artisan db:seed` do Laravel. Grava no banco do `DATABASE_URL`.
 *
 *   pnpm db:seed --email=voce@exemplo.com            todos os seeders para essa conta
 *   pnpm db:seed --email=voce@exemplo.com --fresh    apaga o que os seeders gravaram e grava de novo
 *   pnpm db:seed --email=... --class=BankingSeeder   só um seeder (vários: separados por vírgula)
 *   pnpm db:seed --email=... --seed=42               repete um sorteio (a semente sai no log)
 *   pnpm db:seed --email=... --create                cria a conta no Auth se não existir
 *   pnpm db:seed --list                              lista os seeders, na ordem
 *
 * Sem `--email`, usa `SEED_USER_EMAIL` ou, no banco local, `dev@guara.local` (criado na hora).
 * Num banco que não é o local, exige `--allow-remote=<ref do projeto>`; com `--fresh`, saem todas
 * as metas, tetos, bens, simulações, alertas e posições manuais da conta, também as da pessoa.
 */

const LOCAL_EMAIL = "dev@guara.local";

/** Acha a conta; cria com `--create` ou quando é a conta de desenvolvimento do banco local. */
async function resolveUser(
  { app, isLocal }: SeedScriptContext,
  email: string,
): Promise<{ userId: string }> {
  const db = app.get(ServiceDatabase).db;
  const existing = await findAuthUserId(db, email);
  if (existing) return { userId: existing };
  if (!hasFlag("create") && !(isLocal && email === LOCAL_EMAIL)) {
    throw new Error(`não há conta com o e-mail ${email}; crie no app ou use --create`);
  }
  const password = textOption("password") ?? (isLocal ? SEED_PASSWORD : undefined);
  if (!password) throw new Error("num banco remoto, informe a senha da conta nova: --password=");
  const userId = await createAuthUser(db, { email, password, name: "Usuário Dev" });
  console.log(`conta criada: ${email}`);
  return { userId };
}

function pickSeeders(): readonly Seeder[] | undefined {
  return textOption("class")
    ?.split(",")
    .map((name) => {
      const seeder = findSeeder(name.trim());
      if (!seeder) throw new Error(`seeder desconhecido: ${name} (veja pnpm db:seed --list)`);
      return seeder;
    });
}

async function main(): Promise<void> {
  if (hasFlag("list")) {
    DATABASE_SEEDERS.forEach((seeder, i) => console.log(`${i + 1}. ${seeder.name}`));
    return;
  }
  await runSeedScript(async (context) => {
    const email =
      textOption("email") ??
      process.env.SEED_USER_EMAIL ??
      (context.isLocal ? LOCAL_EMAIL : undefined);
    if (!email) throw new Error("informe a conta: --email=voce@exemplo.com (ou SEED_USER_EMAIL)");
    const seeders = pickSeeders();
    const { userId } = await resolveUser(context, email);
    const seed = textOption("seed");

    console.log(`semeando ${email} (${userId})`);
    await runSeeders(context.app, {
      userId,
      seeders,
      fresh: hasFlag("fresh"),
      seed: seed === undefined ? undefined : Number(seed),
      log: (message) => console.log(`  ${message}`),
    });
    console.log("pronto");
  });
}

void main().catch(exitWithError);
