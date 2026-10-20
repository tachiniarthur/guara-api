import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { Database, schema } from "@/infra/database";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

describe("/v1/me (e2e)", () => {
  let app: INestApplication<App>;
  let auth: TestAuth;
  const users = createUserFactory();

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
    await users.cleanup();
  });

  const bearer = async (userId: string) => `Bearer ${await auth.sign({ sub: userId })}`;

  describe("autenticação", () => {
    it("401 sem token", async () => {
      const response = await request(app.getHttpServer()).get("/v1/me").expect(401);
      expect(response.body.error.code).toBe("UNAUTHORIZED");
    });

    it("401 com token inválido ou expirado", async () => {
      const userId = await users.create();
      const expired = await auth.sign({ sub: userId }, { expiresIn: "-5m" });
      for (const header of ["Bearer abc.def.ghi", `Bearer ${expired}`]) {
        await request(app.getHttpServer()).get("/v1/me").set("Authorization", header).expect(401);
      }
    });
  });

  describe("GET", () => {
    it("cria o profile na primeira chamada e devolve o mesmo depois", async () => {
      const userId = await users.create();
      const authorization = await bearer(userId);

      const first = await request(app.getHttpServer())
        .get("/v1/me")
        .set("Authorization", authorization)
        .expect(200);
      expect(first.body).toEqual({
        id: userId,
        displayName: null,
        avatarUrl: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });

      const second = await request(app.getHttpServer())
        .get("/v1/me")
        .set("Authorization", authorization)
        .expect(200);
      expect(second.body.createdAt).toBe(first.body.createdAt);
    });
  });

  describe("PATCH", () => {
    it("atualiza os campos e o trigger renova o updated_at", async () => {
      const userId = await users.create();
      const authorization = await bearer(userId);
      const created = await request(app.getHttpServer())
        .get("/v1/me")
        .set("Authorization", authorization)
        .expect(200);

      const updated = await request(app.getHttpServer())
        .patch("/v1/me")
        .set("Authorization", authorization)
        .send({ displayName: "  Ana Souza ", avatarUrl: "https://cdn.guara.app/a.png" })
        .expect(200);

      expect(updated.body).toMatchObject({
        id: userId,
        displayName: "Ana Souza",
        avatarUrl: "https://cdn.guara.app/a.png",
      });
      const updatedAt = Date.parse(updated.body.updatedAt as string);
      expect(updatedAt).toBeGreaterThan(Date.parse(created.body.updatedAt as string));

      const cleared = await request(app.getHttpServer())
        .patch("/v1/me")
        .set("Authorization", authorization)
        .send({ avatarUrl: null })
        .expect(200);
      expect(cleared.body).toMatchObject({ displayName: "Ana Souza", avatarUrl: null });
    });

    it("VALIDATION_ERROR com os campos em details", async () => {
      const userId = await users.create();
      const response = await request(app.getHttpServer())
        .patch("/v1/me")
        .set("Authorization", await bearer(userId))
        .send({ displayName: "", avatarUrl: "http://inseguro.com/a.png" })
        .expect(422);

      expect(response.body.error.code).toBe("VALIDATION_ERROR");
      const paths = (response.body.error.details.issues as { path: string }[]).map((i) => i.path);
      expect(paths).toEqual(expect.arrayContaining(["displayName", "avatarUrl"]));
    });

    it("não aceita userId nem campos desconhecidos no body", async () => {
      const userId = await users.create();
      const response = await request(app.getHttpServer())
        .patch("/v1/me")
        .set("Authorization", await bearer(userId))
        .send({ displayName: "X", userId: "00000000-0000-4000-8000-000000000000" })
        .expect(422);
      expect(response.body.error.details.issues[0].code).toBe("unrecognized_keys");
    });
  });

  describe("RLS dentro da API (withUser)", () => {
    it("um usuário não enxerga nem altera o profile de outro", async () => {
      const alice = await users.create();
      const bob = await users.create();
      await request(app.getHttpServer())
        .get("/v1/me")
        .set("Authorization", await bearer(bob))
        .expect(200);

      const database = app.get(Database);
      const { profiles } = schema;

      const visibleToAlice = await database.withUser(alice, (tx) => tx.select().from(profiles));
      expect(visibleToAlice.map((row) => row.userId)).not.toContain(bob);

      const updatedByAlice = await database.withUser(alice, (tx) =>
        tx.update(profiles).set({ displayName: "invadido" }).returning(),
      );
      expect(updatedByAlice.map((row) => row.userId)).not.toContain(bob);

      await expect(
        database.withUser(alice, (tx) => tx.insert(profiles).values({ userId: bob })),
      ).rejects.toThrow();

      const [bobRow] =
        await users.sql`select display_name from public.profiles where user_id = ${bob}`;
      expect(bobRow?.display_name).toBeNull();
    });

    it("o papel volta ao normal depois da transação", async () => {
      const alice = await users.create();
      const database = app.get(Database);
      await database.withUser(alice, () => Promise.resolve());
      await expect(database.ping()).resolves.toBeUndefined();
    });
  });
});
