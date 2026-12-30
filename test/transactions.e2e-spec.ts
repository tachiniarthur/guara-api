import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory, apiAs } from "./utils/test-app";

interface Tx {
  id: string;
  accountId: string;
  occurredOn: string;
  direction: string;
  kind: string;
  merchantName: string | null;
  categoryId: string | null;
  categorySource: string | null;
  note: string | null;
}

describe("lançamentos (e2e)", () => {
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

  async function as(userId: string) {
    const api = await apiAs(app, auth, userId);
    return {
      ...api,
      /** Todas as páginas do filtro. */
      async all(query: string): Promise<Tx[]> {
        const items: Tx[] = [];
        let cursor: string | null = null;
        do {
          const suffix: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
          const res = await api.get(`/v1/transactions?limit=100${query}${suffix}`).expect(200);
          items.push(...(res.body.data as Tx[]));
          cursor = res.body.nextCursor as string | null;
        } while (cursor);
        return items;
      },
    };
  }

  const countOf = async (where: string, userId: string) => {
    const [row] = await users.sql<[{ count: number }]>`
      select count(*)::int as count from public.transactions
      where user_id = ${userId} and ${users.sql.unsafe(where)}
    `;
    return row.count;
  };

  it("sem banco: lista vazia", async () => {
    const api = await as(await users.create());
    const { body } = await api.get("/v1/transactions").expect(200);
    expect(body).toEqual({ data: [], nextCursor: null });
  });

  it("lista tudo por cursor, do mais recente ao mais antigo, e filtra", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    const api = await as(userId);

    const all = await api.all("");
    expect(all).toHaveLength(await countOf("true", userId));
    const days = all.map((item) => item.occurredOn);
    expect(days).toEqual([...days].sort().reverse());

    const card = all.find((item) => item.kind === "purchase")!.accountId;
    expect((await api.all(`&accountId=${card}`)).every((item) => item.accountId === card)).toBe(
      true,
    );

    const food = await api.all("&categoryId=food");
    expect(food.length).toBe(
      await countOf("category_id in ('food', 'restaurants', 'groceries', 'bakery')", userId),
    );
    expect(new Set(food.map((item) => item.categoryId)).size).toBeGreaterThan(1);
    expect(await api.all("&categoryId=groceries")).toHaveLength(
      await countOf("category_id = 'groceries'", userId),
    );
    expect(await api.all("&categoryId=uncategorized")).toHaveLength(
      await countOf("category_id is null", userId),
    );

    const income = await api.all("&direction=credit&kind=income");
    expect(income.length).toBeGreaterThan(0);
    expect(income.every((item) => item.direction === "credit" && item.kind === "income")).toBe(
      true,
    );

    const uber = await api.all("&q=uber");
    expect(uber).toHaveLength(await countOf("merchant_key = 'uber'", userId));

    const window = await api.all(`&from=${days.at(-1)}&to=${days.at(-1)}`);
    expect(window.every((item) => item.occurredOn === days.at(-1))).toBe(true);

    await api.get("/v1/transactions?from=2026-10-10&to=2026-10-01").expect(422);
    await api.get("/v1/transactions?categoryId=nao_existe").expect(422);
    await api.get("/v1/transactions?limit=500").expect(422);
  });

  it("corrige categoria e nota: escolha à mão fica, a regra do provedor não volta", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    const api = await as(userId);
    const uber = (await api.all("&q=uber"))[0]!;

    const { body } = await api
      .patch(`/v1/transactions/${uber.id}`, { categoryId: "leisure", note: "  corrida do show  " })
      .expect(200);
    expect(body).toMatchObject({
      transaction: {
        id: uber.id,
        categoryId: "leisure",
        categorySource: "manual",
        note: "corrida do show",
      },
      rule: null,
      reapplyQueued: false,
    });
    expect((await api.get(`/v1/transactions/${uber.id}`).expect(200)).body).toMatchObject({
      categoryId: "leisure",
      note: "corrida do show",
    });

    // Nota vazia apaga; categoria null deixa sem categoria.
    const cleared = await api
      .patch(`/v1/transactions/${uber.id}`, { note: "", categoryId: null })
      .expect(200);
    expect(cleared.body.transaction).toMatchObject({
      note: null,
      categoryId: null,
      categorySource: null,
    });

    await api.patch(`/v1/transactions/${uber.id}`, {}).expect(422);
    await api.patch(`/v1/transactions/${uber.id}`, { categoryId: "nao_existe" }).expect(422);
    await api.patch(`/v1/transactions/${uber.id}`, { categoryId: "uncategorized" }).expect(422);
    await api.patch(`/v1/transactions/${uber.id}`, { note: "x".repeat(501) }).expect(422);
    await api
      .patch(`/v1/transactions/${uber.id}`, { categoryId: "leisure", applyToPast: true })
      .expect(422);
  });

  it("aplicar aos próximos cria a regra do estabelecimento; de novo, atualiza a mesma; passado num job", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    const api = await as(userId);
    const [first, second] = await api.all("&q=uber");

    const created = await api
      .patch(`/v1/transactions/${first!.id}`, { categoryId: "leisure", applyToFuture: true })
      .expect(200);
    expect(created.body.rule).toMatchObject({
      matchType: "merchant",
      pattern: "uber",
      categoryId: "leisure",
      accountId: null,
    });

    const updated = await api
      .patch(`/v1/transactions/${second!.id}`, {
        categoryId: "health",
        applyToFuture: true,
        applyToPast: true,
      })
      .expect(200);
    expect(updated.body).toMatchObject({
      rule: { id: created.body.rule.id, categoryId: "health" },
      reapplyQueued: true,
    });

    // O job da fila `spending` reaplica: a escolha à mão do primeiro fica.
    await rig.processor.applyCategoryRule({ userId, ruleId: created.body.rule.id as string });
    const after = await api.all("&q=uber");
    const byId = new Map(after.map((item) => [item.id, item]));
    expect(byId.get(first!.id)).toMatchObject({ categoryId: "leisure", categorySource: "manual" });
    expect(
      after.some((item) => item.categoryId === "health" && item.categorySource === "rule"),
    ).toBe(true);
  });

  it("aplicar aos próximos vale para todos os valores, mesmo com regra por faixa", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    const api = await as(userId);
    const [item] = await api.all("&q=uber");
    const ranged = await api
      .post("/v1/category-rules", {
        categoryId: "health",
        matchType: "merchant",
        pattern: "uber",
        minAmountCents: 5_000,
      })
      .expect(201);

    const corrected = await api
      .patch(`/v1/transactions/${item!.id}`, { categoryId: "leisure", applyToFuture: true })
      .expect(200);
    expect(corrected.body.rule).toMatchObject({
      id: ranged.body.id,
      categoryId: "leisure",
      minAmountCents: null,
    });
  });

  it("sem estabelecimento reconhecido não aplica aos próximos", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    const api = await as(userId);
    const [row] = await users.sql<[{ id: string }]>`
      select id from public.transactions where user_id = ${userId} and merchant_name is null limit 1
    `;
    const res = await api
      .patch(`/v1/transactions/${row.id}`, { categoryId: "other", applyToFuture: true })
      .expect(422);
    expect(res.body.error.message).toContain("estabelecimento");
    // Nada da correção fica gravado.
    const { body } = await api.get(`/v1/transactions/${row.id}`).expect(200);
    expect(body.categorySource).not.toBe("manual");
  });

  it("outra conta não vê nem corrige; exige login", async () => {
    const owner = await users.create();
    await rig.seed(owner);
    const [item] = await (await as(owner)).all("&q=uber");
    const stranger = await as(await users.create());
    await stranger.get(`/v1/transactions/${item!.id}`).expect(404);
    await stranger.patch(`/v1/transactions/${item!.id}`, { note: "minha" }).expect(404);
    expect((await stranger.get("/v1/transactions").expect(200)).body.data).toEqual([]);
    await request(app.getHttpServer()).get("/v1/transactions").expect(401);
  });
});
