import { NestFactory } from "@nestjs/core";
import { AppConfig } from "@/config";
import { validateEnvOrExit } from "@/bootstrap/validate-env";
import { DevSeedModule } from "@/modules/transactions/dev-seed/dev-seed.module";
import { DevSeedService } from "@/modules/transactions/dev-seed/dev-seed.service";

/** Usuário fixo do seed (só no Supabase local). Documentado no README. */
export const DEV_SEED_EMAIL = "dev@guara.local";
export const DEV_SEED_PASSWORD = "guara-dev-123";

/** Cria o usuário no Auth local (ou acha o que já existe) e devolve o id. */
async function ensureUser(config: AppConfig): Promise<string> {
  const base = config.get("SUPABASE_URL").replace(/\/$/, "");
  const key = config.get("SUPABASE_SERVICE_ROLE_KEY");
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  const created = await fetch(`${base}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      email: DEV_SEED_EMAIL,
      password: DEV_SEED_PASSWORD,
      email_confirm: true,
      user_metadata: { name: "Usuário Dev" },
    }),
  });
  if (created.ok) return ((await created.json()) as { id: string }).id;
  // Já existe: procura pelo e-mail.
  const list = await fetch(`${base}/auth/v1/admin/users?page=1&per_page=1000`, { headers });
  if (!list.ok) throw new Error(`Auth local respondeu ${list.status} ao listar usuários`);
  const { users } = (await list.json()) as { users: Array<{ id: string; email?: string }> };
  const found = users.find((user) => user.email === DEV_SEED_EMAIL);
  if (!found) throw new Error(`Auth local respondeu ${created.status} ao criar o usuário`);
  return found.id;
}

/**
 * `pnpm db:seed:dev`: usuário de teste no plano Pro, com conta corrente, cartão e uns 6 meses de lançamentos
 * no Supabase LOCAL. Recusa produção e banco fora do localhost. Rodar de novo recria os dados.
 */
async function main(): Promise<void> {
  validateEnvOrExit();
  const app = await NestFactory.createApplicationContext(DevSeedModule, {
    logger: ["error", "warn"],
  });
  try {
    const seed = app.get(DevSeedService);
    seed.assertLocal();
    const userId = await ensureUser(app.get(AppConfig));
    const result = await seed.seedUser(userId);
    console.log(
      [
        `Seed de desenvolvimento gravado para ${DEV_SEED_EMAIL} (senha ${DEV_SEED_PASSWORD}).`,
        `userId: ${result.userId}`,
        `${result.transactions} lançamentos (${result.historyIds.length} no histórico, ${result.recentIds.length} nas últimas 2 semanas).`,
      ].join("\n"),
    );
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
