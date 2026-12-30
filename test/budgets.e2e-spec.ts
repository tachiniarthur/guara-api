import type { INestApplication } from "@nestjs/common";
import type { App } from "supertest/types";
import { addMonthsToDayKey, monthKeyInSaoPaulo } from "@/shared/dates";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory, apiAs } from "./utils/test-app";

interface SummaryItem {
  budget: { id: string; categoryId: string | null; limitCents: number };
  categoryName: string | null;
  spentCents: number | null;
  remainingCents: number | null;
  usedPct: string | null;
  projectedCents: number | null;
  status: string | null;
  noticesSent: number[];
}

describe("tetos de gasto (e2e)", () => {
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

  const as = (userId: string) => apiAs(app, auth, userId);

  const noticesOf = (userId: string) =>
    users.sql<{ budget_id: string; band: number; notification_id: string | null }[]>`
      select budget_id, band, notification_id from public.budget_notices
      where user_id = ${userId} order by band
    `;

  it("CRUD e validações: categoria de cima ou total, um por categoria", async () => {
    const api = await as(await users.create());
    const total = await api
      .post("/v1/budgets", { categoryId: null, limitCents: 500_000 })
      .expect(201);
    expect(total.body).toMatchObject({ categoryId: null, limitCents: 500_000 });
    await api.post("/v1/budgets", { categoryId: null, limitCents: 1 }).expect(409);
    await api.post("/v1/budgets", { categoryId: "food", limitCents: 100_000 }).expect(201);
    await api.post("/v1/budgets", { categoryId: "food", limitCents: 1 }).expect(409);
    await api.post("/v1/budgets", { categoryId: "groceries", limitCents: 1 }).expect(422);
    await api.post("/v1/budgets", { categoryId: "nope", limitCents: 1 }).expect(422);
    await api.post("/v1/budgets", { categoryId: "food", limitCents: 0 }).expect(422);

    const updated = await api
      .patch(`/v1/budgets/${total.body.id}`, { limitCents: 600_000 })
      .expect(200);
    expect(updated.body.limitCents).toBe(600_000);
    expect((await api.get("/v1/budgets").expect(200)).body.data).toHaveLength(2);
    await api.delete(`/v1/budgets/${total.body.id}`).expect(204);
    await api.delete(`/v1/budgets/${total.body.id}`).expect(404);
  });

  it("resumo do mês: gasto igual ao das análises, status e projeção; sem conta, null", async () => {
    const userId = await users.create();
    const api = await as(userId);
    await api.post("/v1/budgets", { categoryId: "food", limitCents: 10_000_000 }).expect(201);
    await api.post("/v1/budgets", { categoryId: null, limitCents: 10_000_000 }).expect(201);

    const empty = await api.get("/v1/budgets/summary").expect(200);
    expect(empty.body.hasAccounts).toBe(false);
    expect((empty.body.items as SummaryItem[]).every((item) => item.spentCents === null)).toBe(
      true,
    );

    await rig.seedAndSync(userId);
    const summary = await api.get("/v1/budgets/summary").expect(200);
    const items = summary.body.items as SummaryItem[];
    const insights = await api.get("/v1/insights/spending").expect(200);
    const foodSpent =
      (insights.body.categories as Array<{ categoryId: string | null; spentCents: number }>).find(
        (row) => row.categoryId === "food",
      )?.spentCents ?? 0;

    const food = items.find((item) => item.budget.categoryId === "food")!;
    const total = items.find((item) => item.budget.categoryId === null)!;
    expect(food).toMatchObject({
      categoryName: "Alimentação",
      spentCents: foodSpent,
      status: "ok",
    });
    expect(total.spentCents).toBe(insights.body.spentCents);
    expect(total.remainingCents).toBe(10_000_000 - total.spentCents!);
    expect(total.projectedCents!).toBeGreaterThanOrEqual(total.spentCents!);

    await api.get("/v1/budgets/summary?month=2999-01").expect(422);
  });

  it("o resumo só mostra os meses do plano, como as análises", async () => {
    const thisMonth = monthKeyInSaoPaulo(new Date());
    const monthsAgo = (count: number) => addMonthsToDayKey(`${thisMonth}-01`, -count).slice(0, 7);
    const summaryStatus = async (plan: "basic" | "plus", month: string) => {
      const api = await as(await users.create({ plan }));
      return (await api.get(`/v1/budgets/summary?month=${month}`)).status;
    };
    await expect(summaryStatus("basic", thisMonth)).resolves.toBe(200);
    await expect(summaryStatus("basic", monthsAgo(1))).resolves.toBe(403);
    await expect(summaryStatus("plus", monthsAgo(11))).resolves.toBe(200);
    await expect(summaryStatus("plus", monthsAgo(12))).resolves.toBe(403);
  });

  it("pedidos simultâneos não passam do limite do plano", async () => {
    const api = await as(await users.create({ plan: "basic" }));
    const categories = ["food", "transport", "health", "leisure"];
    const statuses = await Promise.all(
      categories.map(
        async (categoryId) =>
          (await api.post("/v1/budgets", { categoryId, limitCents: 1_000 })).status,
      ),
    );
    expect(statuses.filter((status) => status === 201)).toHaveLength(2);
    expect(statuses.filter((status) => status === 403)).toHaveLength(2);
  });

  it("avisos: cada faixa uma vez por teto e mês, mesmo rodando o job de novo", async () => {
    const userId = await users.create();
    const api = await as(userId);
    // Teto total pequeno: passa dos 80% e dos 100% com o seed. Alimentação enorme: nenhum aviso.
    const total = await api.post("/v1/budgets", { categoryId: null, limitCents: 100 }).expect(201);
    await api.post("/v1/budgets", { categoryId: "food", limitCents: 99_999_999 }).expect(201);

    await rig.seedAndSync(userId);
    const notices = await noticesOf(userId);
    expect(notices.map((notice) => [notice.budget_id, notice.band])).toEqual([
      [total.body.id, 80],
      [total.body.id, 100],
    ]);
    expect(notices.every((notice) => notice.notification_id !== null)).toBe(true);

    const notifications = await users.sql<{ type: string; title: string }[]>`
      select type, title from public.notifications
      where user_id = ${userId} and type like 'budget_%' order by type
    `;
    expect(notifications).toEqual([
      { type: "budget_exceeded", title: "Você passou do teto do mês" },
      { type: "budget_threshold_reached", title: "Você já usou 80% do teto do mês" },
    ]);

    await rig.seedAndSync(userId);
    expect(await noticesOf(userId)).toHaveLength(2);
    const summary = await api.get("/v1/budgets/summary").expect(200);
    const item = (summary.body.items as SummaryItem[]).find(
      (row) => row.budget.id === total.body.id,
    )!;
    expect(item).toMatchObject({ status: "exceeded", noticesSent: [80, 100] });
  });

  it("aviso de teto desligado nas preferências: fica na inbox, sem push nem e-mail", async () => {
    const userId = await users.create();
    await users.sql`
      insert into public.notification_settings (user_id, budget_alerts_enabled)
      values (${userId}, false)
    `;
    const api = await as(userId);
    await api.post("/v1/budgets", { categoryId: null, limitCents: 100 }).expect(201);
    await rig.seedAndSync(userId);

    const [notice] = await noticesOf(userId);
    await rig.delivery.deliver(notice!.notification_id!, false);
    const deliveries = await users.sql<{ status: string; skip_reason: string | null }[]>`
      select status, skip_reason from public.notification_deliveries
      where notification_id = ${notice!.notification_id}
    `;
    expect(deliveries.length).toBeGreaterThan(0);
    expect(
      deliveries.every(
        (row) => row.status === "skipped" && row.skip_reason === "category_disabled",
      ),
    ).toBe(true);
  });

  it("outra conta não vê nem altera os tetos", async () => {
    const owner = await as(await users.create());
    const created = await owner
      .post("/v1/budgets", { categoryId: null, limitCents: 1_000 })
      .expect(201);
    const other = await as(await users.create());
    expect((await other.get("/v1/budgets").expect(200)).body.data).toEqual([]);
    await other.patch(`/v1/budgets/${created.body.id}`, { limitCents: 5 }).expect(404);
    await other.delete(`/v1/budgets/${created.body.id}`).expect(404);
  });
});
