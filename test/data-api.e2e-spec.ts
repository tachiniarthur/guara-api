/**
 * O banco só é acessado pela API, pelo papel `guara_api`. Aqui, com um usuário de verdade do
 * Supabase Auth local, as duas camadas que fecham o acesso direto:
 * 1. a Data API (PostgREST e GraphQL) não responde por nenhuma tabela (`[api]` desligada no
 *    `supabase/config.toml`; em produção, os passos de "Deploy" no README);
 * 2. mesmo que ela volte, `anon`, `authenticated` e `service_role` (os papéis com que o PostgREST
 *    executa) não leem nem executam nada do `public`.
 * O Auth continua no ar: login, refresh de token e JWKS, e a API aceita o token real.
 */
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import request from "supertest";
import type { App } from "supertest/types";
import { AppModule } from "@/app.module";
import { configureHttpApp } from "@/bootstrap/configure-http-app";

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SECRET_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const PASSWORD = "Senha-de-teste-123";

interface Session {
  access_token: string;
  refresh_token: string;
  user: { id: string };
}

/** Chave publicável da stack local (a que o app usaria no front), lida do `supabase status`. */
function localPublishableKey(): string {
  const output = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
    cwd: `${__dirname}/..`,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const status = JSON.parse(output.slice(output.indexOf("{"))) as { PUBLISHABLE_KEY?: string };
  if (!status.PUBLISHABLE_KEY) throw new Error("supabase status sem PUBLISHABLE_KEY");
  return status.PUBLISHABLE_KEY;
}

async function auth(path: string, apiKey: string, body: object): Promise<Response> {
  return fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    method: "POST",
    headers: {
      apikey: apiKey,
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

describe("acesso direto ao banco pela Data API do Supabase (e2e)", () => {
  const sql = postgres(process.env.DATABASE_SERVICE_URL || process.env.DATABASE_URL!, { max: 1 });
  const email = `e2e-data-api-${randomUUID()}@guara.test`;
  let publishableKey: string;
  let session: Session;
  let app: INestApplication<App>;

  beforeAll(async () => {
    publishableKey = localPublishableKey();
    const created = await auth("/admin/users", SECRET_KEY, {
      email,
      password: PASSWORD,
      email_confirm: true,
    });
    expect(created.status).toBe(200);
    const login = await auth("/token?grant_type=password", publishableKey, {
      email,
      password: PASSWORD,
    });
    expect(login.status).toBe(200);
    session = (await login.json()) as Session;

    // A aplicação com o verificador de verdade (JWKS do Auth local), sem o par de chaves de teste.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: ["error", "warn"] });
    configureHttpApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await sql`delete from auth.users where email = ${email}`;
    await sql.end();
  });

  it("login, refresh de token e JWKS funcionam, e a API aceita o token do Auth", async () => {
    const jwks = await fetch(`${SUPABASE_URL}/auth/v1/.well-known/jwks.json`);
    expect(jwks.status).toBe(200);
    expect(((await jwks.json()) as { keys: unknown[] }).keys.length).toBeGreaterThan(0);

    const refresh = await auth("/token?grant_type=refresh_token", publishableKey, {
      refresh_token: session.refresh_token,
    });
    expect(refresh.status).toBe(200);
    const refreshed = (await refresh.json()) as Session;
    expect(refreshed.user.id).toBe(session.user.id);

    for (const token of [session.access_token, refreshed.access_token]) {
      const me = await request(app.getHttpServer())
        .get("/v1/me")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
      expect(me.body.id).toBe(session.user.id);
    }
  });

  it("PostgREST e GraphQL não alcançam nenhuma tabela, com token de usuário ou chave secreta", async () => {
    const tables = await sql<{ name: string }[]>`
      select relname as name from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'f')
      order by 1
    `;
    expect(tables.length).toBeGreaterThan(0);

    const asUser = { apikey: publishableKey, authorization: `Bearer ${session.access_token}` };
    const asService = { apikey: SECRET_KEY };
    const json = { "content-type": "application/json" };
    const attempts: { label: string; path: string; init: RequestInit }[] = [];
    for (const { name } of tables) {
      for (const [who, headers] of [
        ["usuário", asUser],
        ["service_role", asService],
      ] as const) {
        attempts.push({
          label: `GET ${name} (${who})`,
          path: `/rest/v1/${name}?select=*`,
          init: { headers },
        });
        attempts.push({
          label: `GET ${name} com Accept-Profile: public (${who})`,
          path: `/rest/v1/${name}?select=*`,
          init: { headers: { ...headers, "accept-profile": "public" } },
        });
      }
    }
    attempts.push(
      { label: "lista de tabelas (OpenAPI)", path: "/rest/v1/", init: { headers: asUser } },
      {
        label: "INSERT em profiles",
        path: "/rest/v1/profiles",
        init: {
          method: "POST",
          headers: { ...asUser, ...json },
          body: JSON.stringify({ user_id: session.user.id }),
        },
      },
      {
        label: "RPC claim_push_token",
        path: "/rest/v1/rpc/claim_push_token",
        init: {
          method: "POST",
          headers: { ...asUser, ...json },
          body: JSON.stringify({ p_expo_push_token: "ExponentPushToken[e2e]" }),
        },
      },
      {
        label: "GraphQL",
        path: "/graphql/v1",
        init: {
          method: "POST",
          headers: { ...asUser, ...json },
          body: JSON.stringify({ query: "{ __schema { queryType { fields { name } } } }" }),
        },
      },
    );

    const reachable: string[] = [];
    for (const attempt of attempts) {
      const response = await fetch(`${SUPABASE_URL}${attempt.path}`, attempt.init);
      if (response.ok) reachable.push(`${attempt.label}: ${response.status}`);
    }
    expect(reachable).toEqual([]);
  });

  it("os papéis do PostgREST não leem tabela nem executam função do public", async () => {
    const tables = await sql<{ name: string }[]>`
      select relname as name from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'f')
      order by 1
    `;
    const claims = JSON.stringify({ sub: session.user.id, role: "authenticated" });
    // Como o PostgREST executa: set local role + claims do JWT, numa transação por requisição.
    const asRole = (role: string, statement: string) =>
      sql
        .begin(async (tx) => {
          await tx`select set_config('request.jwt.claims', ${claims}, true)`;
          await tx.unsafe(`set local role ${role}`);
          await tx.unsafe(statement);
          return "ok";
        })
        .catch((error: { code?: string }) => error.code ?? "erro");

    const allowed: string[] = [];
    for (const role of ["anon", "authenticated", "service_role"]) {
      for (const { name } of tables) {
        const result = await asRole(role, `select 1 from public.${name} limit 1`);
        if (result !== "42501") allowed.push(`${role} lê ${name}: ${result}`);
      }
      const rpc = await asRole(role, "select public.claim_push_token('ExponentPushToken[e2e]')");
      if (rpc !== "42501") allowed.push(`${role} executa claim_push_token: ${rpc}`);
    }
    expect(allowed).toEqual([]);

    // Controle negativo: com um grant esquecido, a mesma sonda passa (e tudo é desfeito).
    const leaked = await sql
      .begin(async (tx) => {
        await tx`grant select on table public.profiles to authenticated`;
        await tx`select set_config('request.jwt.claims', ${claims}, true)`;
        await tx`set local role authenticated`;
        await tx`select 1 from public.profiles limit 1`;
        throw new Error("rollback");
      })
      .catch((error: { code?: string; message: string }) => error.code ?? error.message);
    expect(leaked).toBe("rollback");
  });
});
