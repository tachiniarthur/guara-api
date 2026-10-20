/**
 * `withUser()` atrás do pooler em modo transação, como em produção com
 * `DATABASE_POOL_MODE=transaction`. Usa o Supavisor local (`[db.pooler]` em
 * supabase/config.toml), que troca de conexão do Postgres a cada transação.
 */
import { eq, sql } from "drizzle-orm";
import { AppConfig, parseEnv } from "@/config";
import { Database, ServiceDatabase, schema } from "@/infra/database";
import { createUserFactory } from "./utils/test-app";

const POOLER_URL =
  process.env.E2E_POOLER_URL ??
  "postgresql://postgres.pooler-dev:postgres@127.0.0.1:54329/postgres";

describe("withUser() no pooler em modo transação (e2e)", () => {
  const config = new AppConfig(
    parseEnv({
      ...process.env,
      DATABASE_URL: POOLER_URL,
      DATABASE_SERVICE_URL: POOLER_URL,
      DATABASE_POOL_MODE: "transaction",
    }),
  );
  const database = new Database(config);
  const service = new ServiceDatabase(config);
  const users = createUserFactory();
  const { profiles } = schema;

  beforeAll(async () => {
    await database.ping().catch((error: unknown) => {
      throw new Error(
        `pooler local fora do ar em ${POOLER_URL}: confira [db.pooler] enabled = true em ` +
          `supabase/config.toml e rode pnpm supabase start (${String(error)})`,
      );
    });
  });

  afterAll(async () => {
    await database.onApplicationShutdown();
    await service.onApplicationShutdown();
    await users.cleanup();
  });

  const whoAmI = (userId: string) =>
    database.withUser(userId, async (tx) => {
      const [session] = await tx.execute<{ uid: string; role: string; app: string }>(
        sql`select auth.uid()::text as uid, current_user as role,
                   current_setting('application_name') as app`,
      );
      // Sem filtro: o RLS decide o que aparece.
      const visible = await tx.select({ userId: profiles.userId }).from(profiles);
      // Query nomeada: o drizzle pede prepared statement, e só o prepare: false do client
      // (DATABASE_POOL_MODE=transaction) evita "prepared statement does not exist" no pooler.
      const own = await tx
        .select({ userId: profiles.userId })
        .from(profiles)
        .where(eq(profiles.userId, sql.placeholder("userId")))
        .prepare("pooler_e2e_own_profile")
        .execute({ userId });
      return {
        ...session!,
        visible: visible.map((row) => row.userId),
        own: own.map((row) => row.userId),
      };
    });

  it("a conexão passa mesmo pelo Supavisor", async () => {
    const userId = await users.create();
    await expect(whoAmI(userId)).resolves.toMatchObject({ app: "Supavisor" });
  });

  it("isola usuários com transações concorrentes e queries nomeadas do drizzle", async () => {
    const ids = await Promise.all(Array.from({ length: 5 }, () => users.create()));
    await Promise.all(
      ids.map((userId) =>
        database.withUser(userId, (tx) => tx.insert(profiles).values({ userId })),
      ),
    );

    // Bem mais chamadas que conexões no pool (10): as queries ficam na fila do postgres-js e
    // passam por várias conexões do Postgres no pooler.
    const calls = Array.from({ length: 60 }, (_, i) => ids[i % ids.length]!);
    const results = await Promise.all(calls.map((userId) => whoAmI(userId)));

    results.forEach((result, i) => {
      expect(result).toMatchObject({
        uid: calls[i],
        role: "authenticated",
        visible: [calls[i]],
        own: [calls[i]],
      });
    });
  });

  it("papel e claims não vazam para a próxima transação nem travam o ping do health", async () => {
    const userId = await users.create();
    // ServiceDatabase usa o mesmo pool do Supavisor (mesmo usuário e banco): as conexões do
    // Postgres que acabaram de rodar withUser() são reaproveitadas pela conexão de serviço.
    // SQL sem parâmetros fica dentro de transação (fora dela, o pipelining trava o pooler).
    const outside = async () => {
      const [row] = await service.db.transaction((tx) =>
        tx.execute<{ role: string; claims: string | null }>(
          sql`select current_user as role, current_setting('request.jwt.claims', true) as claims`,
        ),
      );
      // Sem valor, current_setting devolve null ou "" (se a conexão já teve o set_config local).
      return { role: row!.role, claims: row!.claims || null };
    };
    const tasks = Array.from({ length: 80 }, (_, i) => {
      const kind = (["withUser", "outside", "ping", "servicePing"] as const)[i % 4]!;
      const run = {
        withUser: () => whoAmI(userId),
        outside,
        ping: () => database.ping(),
        servicePing: () => service.ping(),
      }[kind];
      return run().then((result) => ({ kind, result }));
    });

    for (const { kind, result } of await Promise.all(tasks)) {
      if (kind === "withUser") expect(result).toMatchObject({ uid: userId, role: "authenticated" });
      if (kind === "outside") expect(result).toEqual({ role: "postgres", claims: null });
    }
  });

  it("uma transação que falha no RLS não deixa a conexão suja", async () => {
    const alice = await users.create();
    const bob = await users.create();

    await expect(
      database.withUser(alice, (tx) => tx.insert(profiles).values({ userId: bob })),
    ).rejects.toThrow();
    await expect(whoAmI(alice)).resolves.toMatchObject({ uid: alice, role: "authenticated" });
  });
});
