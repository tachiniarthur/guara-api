import { NestFactory } from "@nestjs/core";
import { sql } from "drizzle-orm";
import { validateEnvOrExit } from "@/bootstrap/validate-env";
import { AppConfig } from "@/config";
import { ServiceDatabase } from "@/infra/database";
import { DATABASE_SEEDERS, findSeeder } from "@/database/seeders/database.seeder";
import { runSeeders } from "@/database/seeders/run-seeders";
import { SeedModule } from "@/database/seeders/seed.module";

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
 * Sem `--email`, usa `SEED_USER_EMAIL` ou, no Supabase local, `dev@guara.local` (criado na hora).
 */

const LOCAL_EMAIL = "dev@guara.local";
const LOCAL_PASSWORD = "guara-dev-123";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function option(name: string): string | true | undefined {
  const prefix = `--${name}`;
  for (const arg of process.argv.slice(2)) {
    if (arg === prefix) return true;
    if (arg.startsWith(`${prefix}=`)) return arg.slice(prefix.length + 1);
  }
  return undefined;
}

function textOption(name: string): string | undefined {
  const value = option(name);
  return typeof value === "string" ? value : undefined;
}

/** Cria a conta pelo Auth admin (precisa da secret key do projeto). */
async function createAuthUser(config: AppConfig, email: string, password: string): Promise<string> {
  const base = config.get("SUPABASE_URL").replace(/\/$/, "");
  const key = config.get("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(`${base}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: "Usuário Dev" },
    }),
  });
  if (!response.ok) throw new Error(`o Auth respondeu ${response.status} ao criar ${email}`);
  return ((await response.json()) as { id: string }).id;
}

async function main(): Promise<void> {
  if (option("list")) {
    DATABASE_SEEDERS.forEach((seeder, i) => console.log(`${i + 1}. ${seeder.name}`));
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
    const local = LOCAL_HOSTS.has(new URL(config.get("SUPABASE_URL")).hostname);
    const email =
      textOption("email") ?? process.env.SEED_USER_EMAIL ?? (local ? LOCAL_EMAIL : undefined);
    if (!email) throw new Error("informe a conta: --email=voce@exemplo.com (ou SEED_USER_EMAIL)");

    const db = app.get(ServiceDatabase).db;
    const found = await db.execute<{ id: string }>(
      sql`select id from auth.users where lower(email) = lower(${email}) limit 1`,
    );
    let userId = found[0]?.id;
    if (!userId) {
      if (!option("create") && !(local && email === LOCAL_EMAIL)) {
        throw new Error(`não há conta com o e-mail ${email}; crie no app ou use --create`);
      }
      const password = textOption("password") ?? LOCAL_PASSWORD;
      userId = await createAuthUser(config, email, password);
      console.log(`conta criada: ${email} (senha ${password})`);
    }

    const classOption = textOption("class");
    const seeders = classOption?.split(",").map((name) => {
      const seeder = findSeeder(name.trim());
      if (!seeder) throw new Error(`seeder desconhecido: ${name} (veja pnpm db:seed --list)`);
      return seeder;
    });

    console.log(`semeando ${email} (${userId})`);
    await runSeeders(app, {
      userId,
      seeders,
      fresh: option("fresh") === true,
      seed: textOption("seed") === undefined ? undefined : Number(textOption("seed")),
      log: (message) => console.log(`  ${message}`),
    });
    console.log("pronto");
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
