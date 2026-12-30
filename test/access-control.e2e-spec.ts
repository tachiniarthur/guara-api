import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { buildOpenApiDocument } from "@/bootstrap/swagger";
import { USER_REQUESTS_PER_MINUTE } from "@/common/http/user-rate-limit.guard";
import { CacheService } from "@/infra/cache";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

/** Rotas abertas de propósito. Uma nova só entra aqui depois de pensar em quem pode chamá-la. */
const PUBLIC_ROUTES = ["GET /v1/health", "POST /v1/auth/email-status", "POST /v1/auth/login"];

/** Rotas de quem tem conta e ainda não tem plano (cadastro, planos, avisos e exclusão). */
const ROUTES_WITHOUT_PLAN = [
  "GET /v1/plans",
  "GET /v1/screens/plans",
  "GET /v1/screens/profile",
  "GET /v1/screens/shell",
];
/** Da conta, mas só fazem sentido com um plano. */
const ACCOUNT_ROUTES_WITH_PLAN = ["/v1/me/plan/billing-period", "/v1/me/layouts/"];
const PREFIXES_WITHOUT_PLAN = ["/v1/me", "/v1/onboarding", "/v1/notifications"];

const METHODS = ["get", "post", "put", "patch", "delete"] as const;
type Method = (typeof METHODS)[number];

const ANY_ID = "00000000-0000-4000-8000-000000000000";

describe("acesso a cada rota (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let routes: Array<{ name: string; method: Method; path: string }>;

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
    // As rotas vêm do contrato: uma nova entra no teste sozinha.
    routes = Object.entries(buildOpenApiDocument(app).paths).flatMap(([path, operations]) =>
      METHODS.filter((method) => operations[method]).map((method) => ({
        name: `${method.toUpperCase()} ${path}`,
        method,
        path: path.replace(/\{\w+\}/g, ANY_ID),
      })),
    );
  });

  afterAll(async () => {
    await app?.close();
    await users.cleanup();
  });

  const call = ({ method, path }: { method: Method; path: string }) =>
    request(app.getHttpServer())[method](path);

  it("sem login, só as rotas públicas respondem", async () => {
    expect(routes.length).toBeGreaterThan(100);
    const open: string[] = [];
    for (const route of routes) {
      const { status } = await call(route);
      if (status !== 401) open.push(route.name);
    }
    expect(open.sort()).toEqual([...PUBLIC_ROUTES].sort());
  });

  it("sem plano, só as rotas da conta respondem", async () => {
    const authorization = `Bearer ${await auth.sign({ sub: await users.create({ plan: null }) })}`;
    const isExpected = ({ name, path }: { name: string; path: string }) =>
      PUBLIC_ROUTES.includes(name) ||
      ROUTES_WITHOUT_PLAN.includes(name) ||
      (PREFIXES_WITHOUT_PLAN.some((prefix) => path === prefix || path.startsWith(`${prefix}/`)) &&
        !ACCOUNT_ROUTES_WITH_PLAN.some((prefix) => path.startsWith(prefix)));
    // Sem corpo, nenhuma destas chamadas grava: a barreira do plano vem antes da validação.
    const mismatches: string[] = [];
    for (const route of routes) {
      if (route.name === "DELETE /v1/me") continue;
      const { status } = await call(route).set("Authorization", authorization);
      if ((status !== 402) !== isExpected(route)) mismatches.push(`${route.name} ${status}`);
    }
    expect(mismatches).toEqual([]);
  });

  it("o limite por conta vale antes da consulta do plano", async () => {
    const userId = await users.create({ plan: null });
    const cache = app.get(CacheService);
    for (let i = 0; i < USER_REQUESTS_PER_MINUTE; i += 1) {
      await cache.countInWindow(`rl:user:${userId}`, 60_000);
    }
    await request(app.getHttpServer())
      .get("/v1/budgets")
      .set("Authorization", `Bearer ${await auth.sign({ sub: userId })}`)
      .expect(429);
  });

  it("nenhuma resposta pode ser guardada pelo navegador ou por um proxy", async () => {
    const authorization = `Bearer ${await auth.sign({ sub: await users.create() })}`;
    const response = await request(app.getHttpServer())
      .get("/v1/me")
      .set("Authorization", authorization)
      .expect(200);
    expect(response.headers["cache-control"]).toBe("no-store");
  });
});
