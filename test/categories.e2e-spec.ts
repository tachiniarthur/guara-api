import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { Database } from "@/infra/database";
import { CategorizationService } from "@/modules/categories/categorization.service";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

describe("categorias (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
  });

  afterAll(async () => {
    await app?.close();
    await users.cleanup();
  });

  it("lista as categorias da migração, em ordem, com as subcategorias", async () => {
    const userId = await users.create();
    const response = await request(app.getHttpServer())
      .get("/v1/categories")
      .set("Authorization", `Bearer ${await auth.sign({ sub: userId })}`)
      .expect(200);

    const ids = (response.body.data as Array<{ id: string }>).map((category) => category.id);
    expect(ids).toHaveLength(20);
    expect(ids.slice(0, 3)).toEqual(["housing", "bills", "food"]);
    expect(response.body.data).toContainEqual({
      id: "food",
      name: "Alimentação",
      kind: "expense",
      subcategories: [
        { id: "restaurants", name: "Restaurantes e delivery" },
        { id: "groceries", name: "Mercado" },
        { id: "bakery", name: "Padaria e café" },
      ],
    });
    expect(response.body.data).toContainEqual(
      expect.objectContaining({ id: "salary", kind: "income" }),
    );
  });

  it("exige login", async () => {
    await request(app.getHttpServer()).get("/v1/categories").expect(401);
  });

  it("guara_api só lê a lista: não grava nem apaga", async () => {
    const userId = await users.create();
    const denied = await users.sql
      .begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
        await tx`set local role guara_api`;
        await tx`delete from public.categories where id = 'other'`;
        return "deleted";
      })
      .catch((error: { code: string }) => error.code);
    expect(denied).toBe("42501");
  });

  const as = async (userId: string) => {
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    const server = app.getHttpServer();
    return {
      get: (path: string) => request(server).get(path).set("Authorization", authorization),
      post: (path: string, body: object) =>
        request(server).post(path).set("Authorization", authorization).send(body),
      patch: (path: string, body: object) =>
        request(server).patch(path).set("Authorization", authorization).send(body),
      delete: (path: string) => request(server).delete(path).set("Authorization", authorization),
    };
  };

  it("regras: CRUD com o padrão normalizado e as validações", async () => {
    const api = await as(await users.create());

    const created = await api
      .post("/v1/category-rules", {
        categoryId: "bakery",
        matchType: "merchant",
        pattern: "  Padaria do ZÉ ",
      })
      .expect(201);
    expect(created.body).toMatchObject({
      categoryId: "bakery",
      matchType: "merchant",
      pattern: "padaria do ze",
      accountId: null,
      minAmountCents: null,
      maxAmountCents: null,
    });
    const id = created.body.id as string;

    // Igual (mesmo tipo e padrão normalizado, sem conta): 409.
    const repeated = await api
      .post("/v1/category-rules", {
        categoryId: "food",
        matchType: "merchant",
        pattern: "PADARIA DO ZE",
      })
      .expect(409);
    expect(repeated.body.error.code).toBe("CONFLICT");

    await api
      .post("/v1/category-rules", { categoryId: "nope", matchType: "description", pattern: "abc" })
      .expect(422);
    await api
      .post("/v1/category-rules", { categoryId: "food", matchType: "description", pattern: "*!" })
      .expect(422);
    await api
      .post("/v1/category-rules", {
        categoryId: "food",
        matchType: "description",
        pattern: "abc",
        minAmountCents: 500,
        maxAmountCents: 100,
      })
      .expect(422);

    const updated = await api
      .patch(`/v1/category-rules/${id}`, { categoryId: "food", maxAmountCents: 5_000 })
      .expect(200);
    expect(updated.body).toMatchObject({ categoryId: "food", maxAmountCents: 5_000 });
    await api.patch(`/v1/category-rules/${id}`, { minAmountCents: 9_000 }).expect(422);

    const list = await api.get("/v1/category-rules").expect(200);
    expect(list.body.data).toHaveLength(1);

    // Outra conta não vê, não altera e não apaga.
    const other = await as(await users.create());
    expect((await other.get("/v1/category-rules").expect(200)).body.data).toEqual([]);
    await other.patch(`/v1/category-rules/${id}`, { pattern: "outra" }).expect(404);
    await other.delete(`/v1/category-rules/${id}`).expect(404);

    await api.delete(`/v1/category-rules/${id}`).expect(204);
    await api.delete(`/v1/category-rules/${id}`).expect(404);
  });

  it("categorize: regra do usuário > provedor > palavra-chave > null, só com as regras dele", async () => {
    const userId = await users.create();
    const otherId = await users.create();
    await (
      await as(userId)
    )
      .post("/v1/category-rules", { categoryId: "food", matchType: "description", pattern: "uber" })
      .expect(201);
    await (
      await as(otherId)
    )
      .post("/v1/category-rules", {
        categoryId: "health",
        matchType: "description",
        pattern: "xpto",
      })
      .expect(201);

    const database = app.get(Database);
    const categorization = app.get(CategorizationService);
    const base = {
      merchantKey: null,
      providerCategory: null,
      accountId: null,
      amountCents: 2_000,
      direction: "debit" as const,
    };
    const results = await database.withUser(userId, (tx) =>
      categorization.categorize(tx, userId, [
        { ...base, key: "rule", description: "UBER *TRIP" },
        { ...base, key: "provider", description: "PAG*1234", providerCategory: "Saúde" },
        { ...base, key: "keyword", description: "IFOOD *PEDIDO" },
        { ...base, key: "none", description: "XPTO 999" },
      ]),
    );
    expect(results).toEqual([
      { key: "rule", categoryId: "food", source: "rule" },
      { key: "provider", categoryId: "health", source: "provider" },
      { key: "keyword", categoryId: "restaurants", source: "keyword" },
      { key: "none", categoryId: null, source: null },
    ]);
  });

  it("RLS: guara_api não grava regra para outra conta", async () => {
    const userId = await users.create();
    const victimId = await users.create();
    const denied = await users.sql
      .begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
        await tx`set local role guara_api`;
        await tx`
          insert into public.category_rules (user_id, category_id, match_type, pattern)
          values (${victimId}, 'food', 'description', 'abc')
        `;
        return "inserted";
      })
      .catch((error: { code: string }) => error.code);
    expect(denied).toBe("42501");
  });
});
