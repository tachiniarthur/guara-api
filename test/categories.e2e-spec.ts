import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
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
});
