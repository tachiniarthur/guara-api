import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { AppModule } from "@/app.module";
import { configureHttpApp } from "@/bootstrap/configure-http-app";
import { TokenVerifier } from "@/common/auth";
import { createTestAuth } from "@/common/auth/testing";

export type TestAuth = Awaited<ReturnType<typeof createTestAuth>>;

/** Provider trocado por um valor no teste (ex.: `[HTTP_FETCH, fixtureFetch().fetchFn]`). */
export type ProviderOverride = [token: unknown, value: unknown];

/** Sobe a aplicação HTTP completa (mesmo pipeline do main.ts) com JWT de teste. */
export async function createTestApp(
  overrides: ProviderOverride[] = [],
): Promise<{ app: INestApplication; auth: TestAuth }> {
  const auth = await createTestAuth();
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(TokenVerifier)
    .useValue(auth.verifier);
  for (const [token, value] of overrides) builder = builder.overrideProvider(token).useValue(value);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ logger: ["error", "warn"] });
  configureHttpApp(app);
  await app.init();
  return { app, auth };
}

/**
 * Cria e remove usuários em `auth.users` pela conexão de serviço. Apagar o usuário apaga em
 * cascata as linhas dele nas tabelas da API.
 */
export function createUserFactory() {
  const sql = postgres(process.env.DATABASE_SERVICE_URL || process.env.DATABASE_URL!, { max: 1 });
  const created: string[] = [];

  return {
    sql,
    async create(): Promise<string> {
      const id = randomUUID();
      await sql`
        insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
        values (${id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
                ${`e2e-${id}@guara.test`}, now(), now())
      `;
      created.push(id);
      return id;
    },
    async cleanup(): Promise<void> {
      if (created.length > 0) await sql`delete from auth.users where id in ${sql(created)}`;
      await sql.end();
    },
  };
}
