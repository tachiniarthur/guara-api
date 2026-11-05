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
        cpfMasked: null,
        phone: null,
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
        .send({
          displayName: "  Ana Souza ",
          avatarUrl: "https://cdn.guara.app/a.png",
          phone: "+5511987654321",
        })
        .expect(200);

      expect(updated.body).toMatchObject({
        id: userId,
        displayName: "Ana Souza",
        avatarUrl: "https://cdn.guara.app/a.png",
        phone: "+5511987654321",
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
        .send({ displayName: "", avatarUrl: "http://inseguro.com/a.png", phone: "11987654321" })
        .expect(422);

      expect(response.body.error.code).toBe("VALIDATION_ERROR");
      const paths = (response.body.error.details.issues as { path: string }[]).map((i) => i.path);
      expect(paths).toEqual(expect.arrayContaining(["displayName", "avatarUrl", "phone"]));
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

  describe("PUT /cpf", () => {
    const CPF_A = "52998224725";
    const CPF_B = "11144477735";

    const put = async (userId: string, cpf: string, status: number) =>
      request(app.getHttpServer())
        .put("/v1/me/cpf")
        .set("Authorization", await bearer(userId))
        .send({ cpf })
        .expect(status);

    it("grava cifrado, devolve só o miolo e é idempotente", async () => {
      const userId = await users.create();
      const first = await put(userId, CPF_A, 200);
      expect(first.body.cpfMasked).toBe("***.982.247-**");
      expect(JSON.stringify(first.body)).not.toContain(CPF_A);
      await put(userId, CPF_A, 200);

      const [row] =
        await users.sql`select cpf_encrypted, cpf_hash from public.profiles where user_id = ${userId}`;
      expect(row?.cpf_encrypted).toMatch(/^v1\./);
      expect(row?.cpf_encrypted).not.toContain(CPF_A);
      expect(row?.cpf_hash).toMatch(/^[0-9a-f]{64}$/);

      const me = await request(app.getHttpServer())
        .get("/v1/me")
        .set("Authorization", await bearer(userId))
        .expect(200);
      expect(me.body.cpfMasked).toBe("***.982.247-**");
    });

    it("422 para CPF inválido ou com máscara", async () => {
      const userId = await users.create();
      for (const cpf of ["52998224726", "11111111111", "529.982.247-25", "123"]) {
        const response = await put(userId, cpf, 422);
        expect(response.body.error.code).toBe("VALIDATION_ERROR");
      }
    });

    it("não troca por outro CPF na mesma conta (409)", async () => {
      const userId = await users.create();
      await put(userId, "12345678909", 200);
      const response = await put(userId, CPF_B, 409);
      expect(response.body.error.code).toBe("CONFLICT");
    });

    it("um CPF só em uma conta (409 CPF_ALREADY_REGISTERED)", async () => {
      const first = await users.create();
      const second = await users.create();
      await put(first, "39053344705", 200);
      const response = await put(second, "39053344705", 409);
      expect(response.body.error.code).toBe("CPF_ALREADY_REGISTERED");
      const [row] = await users.sql`select cpf_hash from public.profiles where user_id = ${second}`;
      expect(row?.cpf_hash ?? null).toBeNull();
    });

    it("o e-mail-status diz se a conta tem senha", async () => {
      const userId = await users.create({ plan: null });
      const email = `e2e-${userId}@guara.test`;
      await users.sql`update auth.users set email_confirmed_at = now() where id = ${userId}`;
      await users.sql`
        insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
        values (${userId}, ${userId}, ${users.sql.json({ sub: userId, email })}, 'email', now(), now())
      `;
      const status = () =>
        request(app.getHttpServer()).post("/v1/auth/email-status").send({ email }).expect(200);

      // Criada só com o código no e-mail: tem conta, mas não tem senha.
      expect((await status()).body).toMatchObject({ exists: true, hasPassword: false });
      // O Supabase grava uma senha aleatória nessas contas: sem a marca, continua "sem senha".
      await users.sql`update auth.users set encrypted_password = 'hash-de-teste' where id = ${userId}`;
      expect((await status()).body).toMatchObject({ exists: true, hasPassword: false });
      await users.sql`
        update auth.users set raw_user_meta_data = ${users.sql.json({ password_set: true })}
        where id = ${userId}
      `;
      expect((await status()).body).toMatchObject({ exists: true, hasPassword: true });
    });

    it("o CPF aparece no e-mail-status e no login só pela função restrita", async () => {
      const userId = await users.create();
      await put(userId, "16899535009", 200);

      const taken = await request(app.getHttpServer())
        .post("/v1/auth/email-status")
        .send({ email: "ninguem@exemplo.com", cpf: "16899535009" })
        .expect(200);
      expect(taken.body).toEqual({
        exists: false,
        providers: [],
        hasPassword: false,
        cpfRegistered: true,
      });

      const free = await request(app.getHttpServer())
        .post("/v1/auth/email-status")
        .send({ email: "ninguem@exemplo.com", cpf: "45317828791" })
        .expect(200);
      expect(free.body.cpfRegistered).toBe(false);

      // O app nunca lê o profiles de outro usuário: só as funções `security definer`.
      const database = app.get(Database);
      const direct = await database.asApi((tx) => tx.select().from(schema.profiles));
      expect(direct).toEqual([]);
    });
  });
});
