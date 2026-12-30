import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import request from "supertest";
import type { App } from "supertest/types";
import { AppModule } from "@/app.module";
import { configureHttpApp } from "@/bootstrap/configure-http-app";
import { TokenVerifier } from "@/common/auth";
import { createTestAuth } from "@/common/auth/testing";
import type { PlanId } from "@/shared/plans";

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

/** Cliente das rotas com o login de um usuário. */
export async function apiAs(app: INestApplication<App>, auth: TestAuth, userId: string) {
  const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
  const server = app.getHttpServer();
  const withLogin = (call: request.Test) => call.set("Authorization", authorization);
  return {
    authorization,
    get: (path: string) => withLogin(request(server).get(path)),
    post: (path: string, body?: object) => withLogin(request(server).post(path)).send(body),
    put: (path: string, body?: object) => withLogin(request(server).put(path)).send(body),
    patch: (path: string, body?: object) => withLogin(request(server).patch(path)).send(body),
    delete: (path: string) => withLogin(request(server).delete(path)),
  };
}

/**
 * Cria e remove usuários em `auth.users` pela conexão de serviço. Apagar o usuário apaga em
 * cascata as linhas dele nas tabelas da API. Todo plano é pago: o usuário nasce com o Pro
 * (sem vencimento), a menos que o teste peça outro ou `plan: null` (sem plano).
 */
export function createUserFactory() {
  const sql = postgres(process.env.DATABASE_SERVICE_URL || process.env.DATABASE_URL!, { max: 1 });
  const created: string[] = [];

  return {
    sql,
    async create({ plan = "pro" }: { plan?: PlanId | null } = {}): Promise<string> {
      const id = randomUUID();
      await sql`
        insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
        values (${id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
                ${`e2e-${id}@guara.test`}, now(), now())
      `;
      created.push(id);
      if (plan) await this.setPlan(id, plan);
      return id;
    },
    /** Troca o plano do usuário (como o pagamento fará), sem vencimento. */
    async setPlan(userId: string, plan: PlanId): Promise<void> {
      await sql`
        insert into public.plan_subscriptions (user_id, plan_id, status, source)
        values (${userId}, ${plan}, 'active', 'dev')
        on conflict (user_id) do update set plan_id = excluded.plan_id
      `;
    },
    async cleanup(): Promise<void> {
      if (created.length > 0) await sql`delete from auth.users where id in ${sql(created)}`;
      await sql.end();
    },
  };
}
