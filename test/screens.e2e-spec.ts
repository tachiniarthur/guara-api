import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

/** Rotas por tela que não dependem de id nem de recurso do plano. */
const SCREEN_PATHS = [
  "/v1/screens/home",
  "/v1/screens/spending",
  "/v1/screens/transactions",
  "/v1/screens/transactions/days",
  "/v1/screens/budgets",
  "/v1/screens/alerts",
  "/v1/screens/price-alerts",
  "/v1/screens/subscriptions",
  "/v1/screens/subscriptions/calendar",
  "/v1/screens/goals",
  "/v1/screens/goals/position-options",
  "/v1/screens/goals/preview?targetCents=100000&targetDate=2030-01-31",
];

/** As contas e o formato têm testes de unidade; aqui, a rota, o plano e a posse dos dados. */
describe("rotas por tela (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let rig: Awaited<ReturnType<typeof createSpendingRig>>;

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
    rig = await createSpendingRig();
  });

  afterAll(async () => {
    await app?.close();
    await rig?.close();
    await users.cleanup();
  });

  async function apiFor(userId: string) {
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    return (path: string) =>
      request(app.getHttpServer()).get(path).set("Authorization", authorization);
  }

  async function seededApi(options?: Parameters<typeof users.create>[0]) {
    const userId = await users.create(options);
    await rig.seedAndSync(userId);
    return apiFor(userId);
  }

  it("responde com e sem dados, em qualquer plano", async () => {
    const emptyAccount = await apiFor(await users.create());
    const basicAccount = await seededApi({ plan: "basic" });
    for (const path of SCREEN_PATHS) {
      await emptyAccount(path).expect(200);
      await basicAccount(path).expect(200);
    }
  });

  it("sem login dá 401 e sem plano dá 402", async () => {
    const withoutPlan = await apiFor(await users.create({ plan: null }));
    for (const path of SCREEN_PATHS) {
      await request(app.getHttpServer()).get(path).expect(401);
      await withoutPlan(path).expect(402);
    }
  });

  it("o detalhe de um item de outra conta é 404", async () => {
    const owner = await seededApi();
    const stranger = await seededApi();
    const transactions = await owner("/v1/transactions?limit=1").expect(200);
    const subscriptions = await owner("/v1/subscriptions").expect(200);
    const paths = [
      `/v1/screens/transactions/${transactions.body.data[0].id}`,
      `/v1/screens/subscriptions/${subscriptions.body.data[0].id}`,
    ];
    for (const path of paths) {
      await owner(path).expect(200);
      await stranger(path).expect(404);
    }
  });

  it("mês fora do plano dá 403", async () => {
    const basicAccount = await seededApi({ plan: "basic" });
    await basicAccount("/v1/screens/spending?month=2020-01").expect(403);
    await basicAccount("/v1/screens/spending/categories/food?month=2020-01").expect(403);
  });
});
