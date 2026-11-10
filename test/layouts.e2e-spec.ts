import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

describe("layouts das telas (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let me: string;
  let other: string;

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
    me = await users.create();
    other = await users.create();
  });

  afterAll(async () => {
    await app?.close();
    await users.cleanup();
  });

  const as = async (userId: string) => {
    const token = await auth.sign({ sub: userId });
    const http = request(app.getHttpServer());
    return {
      get: (path: string) => http.get(path).set("Authorization", `Bearer ${token}`),
      put: (path: string, body: object) =>
        http.put(path).set("Authorization", `Bearer ${token}`).send(body),
      del: (path: string) => http.delete(path).set("Authorization", `Bearer ${token}`),
    };
  };

  const layout = {
    version: 1,
    blocks: [
      { id: "metas", size: "m", hidden: false, compact: false },
      { id: "resumo", size: "l", hidden: false, compact: true, height: "short" },
      {
        id: "pendencias",
        size: "s",
        hidden: false,
        compact: false,
        height: "tall",
        columns: 5,
        minHeight: 420,
      },
      { id: "investimentos", size: "xs", hidden: true, compact: false },
    ],
  };

  it("sem personalização: null (o app usa o padrão)", async () => {
    const api = await as(me);
    await api.get("/v1/me/layouts/home").expect(200, {
      screen: "home",
      version: null,
      blocks: null,
      updatedAt: null,
    });
  });

  it("salva, lê de volta na mesma ordem e só para o próprio usuário", async () => {
    const api = await as(me);
    const saved = await api.put("/v1/me/layouts/home", layout).expect(200);
    expect(saved.body).toMatchObject({ screen: "home", version: 1, blocks: layout.blocks });
    expect((await api.get("/v1/me/layouts/home").expect(200)).body.blocks).toEqual(layout.blocks);
    // Outra tela e outro usuário continuam no padrão.
    expect((await api.get("/v1/me/layouts/spending").expect(200)).body.blocks).toBeNull();
    expect((await (await as(other)).get("/v1/me/layouts/home").expect(200)).body.blocks).toBeNull();
  });

  it("salvar de novo substitui; restaurar padrão apaga", async () => {
    const api = await as(me);
    const next = { version: 2, blocks: [layout.blocks[0]!] };
    await api.put("/v1/me/layouts/home", next).expect(200);
    expect((await api.get("/v1/me/layouts/home").expect(200)).body).toMatchObject(next);
    await api.del("/v1/me/layouts/home").expect(204);
    expect((await api.get("/v1/me/layouts/home").expect(200)).body.blocks).toBeNull();
  });

  it("recusa tela desconhecida, bloco repetido, tamanho inválido e campo a mais", async () => {
    const api = await as(me);
    await api.get("/v1/me/layouts/investimentos").expect(422);
    const block = layout.blocks[0]!;
    await api.put("/v1/me/layouts/home", { version: 1, blocks: [block, block] }).expect(422);
    await api
      .put("/v1/me/layouts/home", { version: 1, blocks: [{ ...block, size: "huge" }] })
      .expect(422);
    await api
      .put("/v1/me/layouts/home", { version: 1, blocks: [{ ...block, chart: "novo" }] })
      .expect(422);
    await api
      .put("/v1/me/layouts/home", { version: 1, blocks: [{ ...block, height: "gigante" }] })
      .expect(422);
    await api
      .put("/v1/me/layouts/home", { version: 1, blocks: [{ ...block, columns: 13 }] })
      .expect(422);
    await api
      .put("/v1/me/layouts/home", { version: 1, blocks: [{ ...block, minHeight: 12.5 }] })
      .expect(422);
  });
});
