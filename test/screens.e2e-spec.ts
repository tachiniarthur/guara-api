import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import request from "supertest";
import type { App } from "supertest/types";
import { ServiceDatabase, schema } from "@/infra/database";
import { moneyLabel } from "@/shared/format";
import type {
  BudgetPreviewScreenResponse,
  BudgetsScreenResponse,
  InvestorQuestionnaireScreenResponse,
} from "@/shared/schemas";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

const { planSubscriptions } = schema;

/** Telas que quem não tem plano também vê. */
const OPEN_PATHS = ["/v1/screens/shell", "/v1/screens/profile", "/v1/screens/plans"];

/** Rotas por tela que não dependem de id nem de recurso do plano. */
const SCREEN_PATHS = [
  "/v1/screens/home",
  "/v1/screens/investor-profile",
  "/v1/screens/notifications",
  "/v1/screens/notifications/items?topic=spending",
  "/v1/screens/spending",
  "/v1/screens/transactions",
  "/v1/screens/transactions/days",
  "/v1/screens/budgets",
  "/v1/screens/budgets/options",
  "/v1/screens/budgets/preview?categoryId=food",
  "/v1/screens/budgets/preview?categoryId=food&limitCents=100000",
  "/v1/screens/planned-expenses",
  "/v1/screens/planned-expenses/suggestions",
  "/v1/screens/planned-expenses/projection",
  "/v1/screens/alerts",
  "/v1/screens/price-alerts",
  "/v1/screens/subscriptions",
  "/v1/screens/subscriptions/calendar",
  "/v1/screens/goals",
  "/v1/screens/goals/position-options",
  "/v1/screens/goals/preview?targetCents=100000&targetDate=2030-01-31",
  "/v1/screens/investments",
  "/v1/screens/investments/performance?period=all",
  "/v1/screens/investments/positions",
  "/v1/screens/investments/allocation",
  "/v1/screens/investments/allocation/profiles",
  "/v1/screens/investments/duplicates",
  "/v1/screens/investments/belongings/preview?valueCents=100000",
  "/v1/screens/report",
  "/v1/screens/report?period=7d",
  "/v1/screens/report/timeline",
  "/v1/screens/report/timeline/days?kind=unusual",
  "/v1/screens/simulator/retirement",
  "/v1/screens/simulator/retirement?years=30&includes=properties,private_pension",
  "/v1/screens/simulator/goal?name=Viagem&costCents=3000000&months=18",
  "/v1/screens/simulator/spending-cut?percent=50",
];

const POSITION_BODY = {
  instrumentType: "cdb",
  name: "CDB Banco X",
  quantity: "1",
  averagePriceCents: 1_000_000,
  manualValueCents: 1_100_000,
};
const BELONGING_BODY = { kind: "vehicle", name: "Carro", valueCents: 5_000_000 };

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
    for (const path of [...OPEN_PATHS, ...SCREEN_PATHS]) {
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
    for (const path of OPEN_PATHS) {
      await request(app.getHttpServer()).get(path).expect(401);
    }
  });

  it("sem plano, o perfil mostra só os dados da conta", async () => {
    const userId = await users.create();
    await rig.seedAndSync(userId);
    await rig.app
      .get(ServiceDatabase)
      .db.delete(planSubscriptions)
      .where(eq(planSubscriptions.userId, userId));
    const api = await apiFor(userId);
    const profile = await api("/v1/screens/profile").expect(200);
    expect(profile.body.investorProfile).toBeNull();
    expect(profile.body.banks).toMatchObject({ planName: null, connections: [] });
    const plans = await api("/v1/screens/plans").expect(200);
    expect(plans.body.current).toBeNull();
    expect(plans.body.plans).toHaveLength(3);
  });

  it("o resultado do questionário não grava nada", async () => {
    const userId = await users.create();
    const api = await apiFor(userId);
    const response = await api("/v1/screens/investor-profile").expect(200);
    const screen = response.body as InvestorQuestionnaireScreenResponse;
    const answers = Object.fromEntries(
      screen.questions.map(({ id, options }) => [id, options[0]!.id]),
    );
    const send = async (body: object) =>
      request(app.getHttpServer())
        .post("/v1/screens/investor-profile/result")
        .set("Authorization", `Bearer ${await auth.sign({ sub: userId })}`)
        .send(body);
    const result = await send({ questionnaireVersion: screen.version, answers });
    expect(result.status).toBe(200);
    expect(result.body.suggested).toBe("conservative");
    expect(result.body.answers).toHaveLength(screen.questions.length);
    expect((await send({ questionnaireVersion: screen.version, answers: {} })).status).toBe(422);
    const after = await api("/v1/screens/investor-profile").expect(200);
    expect(after.body.current).toBeNull();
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
    for (const path of ["report", "report/timeline", "report/timeline/days"]) {
      await basicAccount(`/v1/screens/${path}?period=3m`).expect(403);
    }
  });

  it("o gasto por categoria de meses anteriores só aparece no plano que tem o relatório deles", async () => {
    const historyOf = async (plan: "basic" | "pro") => {
      const api = await seededApi({ plan });
      const list = await api("/v1/screens/budgets").expect(200);
      const preview = await api("/v1/screens/budgets/preview?categoryId=food").expect(200);
      const { previousMonths } = list.body as BudgetsScreenResponse;
      const { history } = preview.body as BudgetPreviewScreenResponse;
      return [previousMonths.length, history.months.length];
    };
    expect(await historyOf("basic")).toEqual([0, 1]);
    expect(await historyOf("pro")).toEqual([2, 6]);
  });

  it("a linha do tempo filtra o tipo em todas as páginas e soma com o relatório", async () => {
    const api = await seededApi();
    const report = await api("/v1/screens/report?period=3m").expect(200);
    const collect = async (kind: string) => {
      const items: Array<{ direction: string; isUnusual: boolean }> = [];
      let cursor: string | null = null;
      do {
        const query: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
        const { body } = await api(
          `/v1/screens/report/timeline/days?period=3m&kind=${kind}${query}`,
        ).expect(200);
        const page = body as { days: Array<{ items: typeof items }>; nextCursor: string | null };
        items.push(...page.days.flatMap((day) => day.items));
        cursor = page.nextCursor;
      } while (cursor);
      return items;
    };
    const all = await collect("all");
    const income = await collect("income");
    const expenses = await collect("expense");
    expect(report.body.movements.linkLabel).toBe(`Ver ${all.length} lançamentos`);
    expect(income.every((item) => item.direction === "credit")).toBe(true);
    expect(expenses.every((item) => item.direction === "debit")).toBe(true);
    expect(income.length + expenses.length).toBe(all.length);
    expect((await collect("unusual")).every((item) => item.isUnusual)).toBe(true);
  });

  it("o saldo do começo do mês não conta as compras no cartão", async () => {
    const userId = await users.create();
    await rig.seedAndSync(userId);
    const api = await apiFor(userId);
    const { body } = await api("/v1/screens/report").expect(200);
    const [row] = await users.sql<Array<{ net: string }>>`
      select coalesce(sum(case t.direction when 'debit' then -t.amount_cents else t.amount_cents end), 0) as net
      from public.transactions t
      join public.bank_accounts a on a.id = t.account_id
      where t.user_id = ${userId} and a.type <> 'credit_card'
        and t.occurred_on between ${body.period.from as string} and ${body.period.to as string}
    `;
    const { points } = body.balance as { points: Array<{ balance: { cents: number } }> };
    const summary = await api("/v1/screens/report/timeline").expect(200);
    const startCents = points.at(-1)!.balance.cents - Number(row!.net);
    expect(body.balance.stats.start.value).toBe(moneyLabel(startCents));
    expect(summary.body.start.value).toBe(moneyLabel(startCents));
  });

  it("a categoria mostra todos os lançamentos do mês, mesmo com mais de uma página", async () => {
    const userId = await users.create();
    await rig.seedAndSync(userId);
    const month = new Date(Date.now() - 45 * 86_400_000).toISOString().slice(0, 7);
    await users.sql`
      insert into public.transactions
        (user_id, account_id, provider_transaction_id, occurred_on, amount_cents, direction, kind,
         description, category_id, category_source)
      select ${userId}, (select id from public.bank_accounts where user_id = ${userId} limit 1),
        'many-' || n, ${`${month}-10`}::date, 100, 'debit', 'purchase', 'Café', 'bakery', 'manual'
      from generate_series(1, 130) as n
    `;
    const api = await apiFor(userId);
    const path = `/v1/screens/spending/categories/bakery?month=${month}`;
    const { body } = await api(path).expect(200);
    const items = (body.days as Array<{ items: unknown[] }>).flatMap((day) => day.items);
    expect(items.length).toBeGreaterThanOrEqual(130);
    expect(body.transactionCountLabel).toBe(`${items.length} lançamentos`);
  });

  it("posição e bem de outra conta são 404, e o mercado depende do plano", async () => {
    const ownerId = await users.create();
    const owner = await apiFor(ownerId);
    const stranger = await apiFor(await users.create());
    const { positionId, belongingId } = await createHoldings(ownerId);
    const position = `/v1/screens/investments/positions/${positionId}`;
    const belonging = `/v1/screens/investments/belongings/${belongingId}`;
    for (const path of [position, `${position}/details`, belonging]) {
      await owner(path).expect(200);
      await stranger(path).expect(404);
    }
    const basicId = await users.create({ plan: "basic" });
    const basic = await apiFor(basicId);
    const { positionId: basicPositionId } = await createHoldings(basicId);
    const basicPosition = `/v1/screens/investments/positions/${basicPositionId}`;
    await basic(basicPosition).expect(200);
    await basic(`${basicPosition}/details`).expect(200);
    for (const section of ["market", "history"]) {
      // Sem ticker não há mercado; no Básico, a recusa do plano vem antes.
      await owner(`${position}/${section}`).expect(404);
      await basic(`${basicPosition}/${section}`).expect(403);
    }
  });

  it("simulações salvas dependem do plano, e a salva pela tela volta com o mesmo valor", async () => {
    const userId = await users.create();
    const api = await apiFor(userId);
    const basic = await apiFor(await users.create({ plan: "basic" }));
    await basic("/v1/screens/simulator/saved").expect(403);
    const simulation = await api(
      "/v1/screens/simulator/goal?name=Carro&costCents=3000000&months=18",
    ).expect(200);
    await request(app.getHttpServer())
      .post("/v1/simulations")
      .set("Authorization", `Bearer ${await auth.sign({ sub: userId })}`)
      .send(simulation.body.save.request)
      .expect(201);
    const saved = await api("/v1/screens/simulator/saved").expect(200);
    expect(saved.body.data).toHaveLength(1);
    expect(saved.body.data[0]).toMatchObject({
      name: "Carro",
      value: simulation.body.save.value,
    });
  });

  /** Uma posição sem ticker e um bem, criados pelas rotas de sempre. */
  async function createHoldings(userId: string) {
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    const post = (path: string, body: object) =>
      request(app.getHttpServer()).post(path).set("Authorization", authorization).send(body);
    const position = await post("/v1/investments/positions", POSITION_BODY).expect(201);
    const belonging = await post("/v1/belongings", BELONGING_BODY).expect(201);
    return { positionId: position.body.id, belongingId: belonging.body.id };
  }
});
