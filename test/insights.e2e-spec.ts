import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { createDevSeeder } from "./utils/dev-seed";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

describe("análises de gastos (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let seeder: Awaited<ReturnType<typeof createDevSeeder>>;
  const today = dayKeyInSaoPaulo(new Date());
  const month = today.slice(0, 7);

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
    seeder = await createDevSeeder();
  });

  afterAll(async () => {
    await app?.close();
    await seeder?.close();
    await users.cleanup();
  });

  const tokenFor = async (userId: string) => `Bearer ${await auth.sign({ sub: userId })}`;
  const get = (authorization: string, path: string) =>
    request(app.getHttpServer()).get(path).set("Authorization", authorization);

  it("sem conta conectada: totais null, nunca zero", async () => {
    const token = await tokenFor(await users.create());
    const summary = await get(token, "/v1/insights/spending").expect(200);
    expect(summary.body).toEqual({
      month,
      hasAccounts: false,
      spentCents: null,
      incomeCents: null,
      balanceCents: null,
      categories: [],
      topMerchants: [],
    });
    const monthly = await get(token, "/v1/insights/spending/monthly?months=3").expect(200);
    expect(monthly.body.hasAccounts).toBe(false);
    expect(monthly.body.months).toHaveLength(3);
    const rows = monthly.body.months as Array<{ spentCents: number | null }>;
    expect(rows.every((row) => row.spentCents === null)).toBe(true);
  });

  it("mês com o seed: gasto, receita, categorias com subcategorias e média dos 3 meses", async () => {
    const userId = await users.create();
    await seeder.seed(userId);
    const token = await tokenFor(userId);
    const previous = addMonthsToDayKey(`${month}-01`, -1).slice(0, 7);

    const response = await get(token, `/v1/insights/spending?month=${previous}`).expect(200);
    const body = response.body as {
      spentCents: number;
      incomeCents: number;
      balanceCents: number;
      categories: Array<{
        categoryId: string | null;
        name: string;
        spentCents: number;
        sharePct: string;
        averageCents: number | null;
        changePct: string | null;
        subcategories: Array<{ categoryId: string; spentCents: number }>;
      }>;
      topMerchants: Array<{ merchantKey: string; spentCents: number }>;
    };
    expect(body.incomeCents).toBe(650_000);
    expect(body.balanceCents).toBe(body.incomeCents - body.spentCents);
    expect(body.categories.reduce((total, row) => total + row.spentCents, 0)).toBe(body.spentCents);

    // Mercado, Restaurantes e Padaria somam em Alimentação.
    const food = body.categories.find((row) => row.categoryId === "food");
    expect(food?.name).toBe("Alimentação");
    expect(food?.subcategories.map((sub) => sub.categoryId).sort()).toEqual(
      ["bakery", "groceries", "restaurants"].sort(),
    );
    expect(food?.subcategories.reduce((total, sub) => total + sub.spentCents, 0)).toBe(
      food?.spentCents,
    );
    // Seed tem 6 meses: o mês anterior tem os 3 anteriores completos, então há média.
    expect(food?.averageCents).not.toBeNull();
    expect(
      body.categories.some((row) => row.categoryId === null && row.name === "Sem categoria"),
    ).toBe(true);
    expect(body.topMerchants.length).toBeGreaterThan(0);
    expect(body.topMerchants.length).toBeLessThanOrEqual(5);
  });

  it("série mensal bate com o resumo de cada mês", async () => {
    const userId = await users.create();
    await seeder.seed(userId);
    const token = await tokenFor(userId);
    const monthly = await get(token, "/v1/insights/spending/monthly?months=6").expect(200);
    const months = monthly.body.months as Array<{ month: string; spentCents: number }>;
    expect(months.at(-1)?.month).toBe(month);
    for (const row of months) {
      const summary = await get(token, `/v1/insights/spending?month=${row.month}`).expect(200);
      expect(summary.body.spentCents).toBe(row.spentCents);
    }
  });

  it("série diária: soma dos dias = resumo do mês; mês fechado vai até o último dia", async () => {
    const empty = await get(await tokenFor(await users.create()), "/v1/insights/spending/daily");
    expect(empty.status).toBe(200);
    expect(empty.body).toMatchObject({ hasAccounts: false, month, days: [] });

    const userId = await users.create();
    await seeder.seed(userId);
    const token = await tokenFor(userId);
    for (const target of [month, addMonthsToDayKey(`${month}-01`, -1).slice(0, 7)]) {
      const daily = await get(token, `/v1/insights/spending/daily?month=${target}`).expect(200);
      const summary = await get(token, `/v1/insights/spending?month=${target}`).expect(200);
      const days = daily.body.days as Array<{
        day: number;
        incomeCents: number;
        spentCents: number;
      }>;
      expect(days.map((item) => item.day)).toEqual(
        Array.from({ length: daily.body.throughDay }, (_, index) => index + 1),
      );
      expect(days.reduce((sum, item) => sum + item.spentCents, 0)).toBe(summary.body.spentCents);
      expect(days.reduce((sum, item) => sum + item.incomeCents, 0)).toBe(summary.body.incomeCents);
      if (target !== month) expect(daily.body.throughDay).toBe(daily.body.daysInMonth);
    }
  });

  it("lançamentos de uma categoria (com as subcategorias), paginados, e os sem categoria", async () => {
    const userId = await users.create();
    await seeder.seed(userId);
    const token = await tokenFor(userId);
    const previous = addMonthsToDayKey(`${month}-01`, -1).slice(0, 7);

    const first = await get(
      token,
      `/v1/insights/spending/categories/food?month=${previous}&limit=5`,
    ).expect(200);
    expect(first.body.name).toBe("Alimentação");
    expect(first.body.transactions.data).toHaveLength(5);
    expect(first.body.transactions.nextCursor).toEqual(expect.any(String));
    const categories = new Set(
      (first.body.transactions.data as Array<{ categoryId: string }>).map(
        (item) => item.categoryId,
      ),
    );
    expect(
      [...categories].every((id) => ["food", "groceries", "restaurants", "bakery"].includes(id)),
    ).toBe(true);
    const summary = await get(token, `/v1/insights/spending?month=${previous}`).expect(200);
    const summaryCategories = summary.body.categories as Array<{
      categoryId: string | null;
      spentCents: number;
    }>;
    expect(first.body.spentCents).toBe(
      summaryCategories.find((row) => row.categoryId === "food")?.spentCents,
    );

    const none = await get(token, `/v1/insights/spending/categories/uncategorized`).expect(200);
    expect(none.body).toMatchObject({ categoryId: null, name: "Sem categoria" });
    expect(
      (none.body.transactions.data as Array<{ categoryId: null }>).every(
        (item) => item.categoryId === null,
      ),
    ).toBe(true);
    // Não expõe campos internos do provedor.
    expect(none.body.transactions.data[0]).not.toHaveProperty("providerCategory");
  });

  it("maiores estabelecimentos: estorno desconta e o nome é o do lançamento mais recente", async () => {
    const userId = await users.create();
    await seeder.seed(userId);
    const last = addMonthsToDayKey(`${month}-01`, -1).slice(0, 7);
    const [account] = await users.sql<[{ id: string }]>`
      select id from public.bank_accounts where user_id = ${userId} limit 1
    `;
    const add = (day: string, name: string, cents: number, direction: string, kind: string) =>
      users.sql`
        insert into public.transactions
          (user_id, account_id, provider_transaction_id, occurred_on, amount_cents, direction, kind,
           description, merchant_name, merchant_key)
        values (${userId}, ${account.id}, ${`e2e-${day}-${direction}`}, ${`${last}-${day}`}, ${cents},
                ${direction}, ${kind}, ${name}, ${name}, 'loja e2e')
      `;
    await add("03", "LOJA E2E 01", 90_000_000, "debit", "purchase");
    await add("05", "Loja E2E", 10_000_000, "credit", "refund");

    const { body } = await get(
      await tokenFor(userId),
      `/v1/insights/spending?month=${last}`,
    ).expect(200);
    expect(body.topMerchants[0]).toEqual({
      merchantKey: "loja e2e",
      merchantName: "Loja E2E",
      spentCents: 80_000_000,
      count: 2,
    });
  });

  it("validação: mês futuro 422, categoria desconhecida 404, sem login 401", async () => {
    const token = await tokenFor(await users.create());
    const next = addMonthsToDayKey(`${month}-01`, 1).slice(0, 7);
    await get(token, `/v1/insights/spending?month=${next}`).expect(422);
    await get(token, "/v1/insights/spending?month=2026-13").expect(422);
    await get(token, "/v1/insights/spending/categories/nope").expect(404);
    await request(app.getHttpServer()).get("/v1/insights/spending").expect(401);
  });

  it("outra conta não enxerga os lançamentos do seed", async () => {
    const owner = await users.create();
    await seeder.seed(owner);
    const own = await get(await tokenFor(owner), "/v1/insights/spending").expect(200);
    expect(own.body.hasAccounts).toBe(true);
    const other = await tokenFor(await users.create());
    const response = await get(other, "/v1/insights/spending").expect(200);
    expect(response.body.hasAccounts).toBe(false);
  });
});
