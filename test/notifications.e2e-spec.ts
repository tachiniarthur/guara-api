import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

describe("aparelhos e preferências de aviso (e2e)", () => {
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
  let tokenSeq = 0;
  const newToken = () => `ExponentPushToken[e2e-${Date.now()}-${tokenSeq++}]`;

  const register = async (userId: string, expoPushToken: string, platform = "ios", status = 200) =>
    request(app.getHttpServer())
      .post("/v1/me/devices")
      .set("Authorization", await bearer(userId))
      .send({ expoPushToken, platform })
      .expect(status);

  const listDevices = async (userId: string) =>
    (
      await request(app.getHttpServer())
        .get("/v1/me/devices")
        .set("Authorization", await bearer(userId))
        .expect(200)
    ).body as { data: { id: string; platform: string }[] };

  describe("aparelhos", () => {
    it("registra, renova pelo mesmo token e não devolve o token", async () => {
      const userId = await users.create();
      const token = newToken();

      const first = await register(userId, token);
      expect(first.body).toEqual({
        id: expect.any(String),
        platform: "ios",
        lastSeenAt: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });

      const again = await register(userId, token, "android");
      expect(again.body.id).toBe(first.body.id);
      expect(again.body.platform).toBe("android");
      expect((await listDevices(userId)).data).toHaveLength(1);
    });

    it("guarda os 20 aparelhos usados por último", async () => {
      const userId = await users.create();
      const oldest = await register(userId, newToken());
      for (let index = 0; index < 20; index += 1) await register(userId, newToken());
      const { data } = await listDevices(userId);
      expect(data).toHaveLength(20);
      expect(data.map((device) => device.id)).not.toContain(oldest.body.id);
    });

    it("o token sai da outra conta quando outro usuário registra o mesmo aparelho", async () => {
      const alice = await users.create();
      const bob = await users.create();
      const shared = newToken();
      const aliceOther = newToken();
      await register(alice, shared);
      await register(alice, aliceOther);

      await register(bob, shared);

      const aliceDevices = await users.sql<{ expo_push_token: string }[]>`
        select expo_push_token from public.user_devices where user_id = ${alice}
      `;
      expect(aliceDevices.map((row) => row.expo_push_token)).toEqual([aliceOther]);
      expect((await listDevices(bob)).data).toHaveLength(1);
    });

    it("claim_push_token recusa sessão sem usuário e não é executável por anon", async () => {
      await expect(users.sql`select public.claim_push_token(${newToken()})`).rejects.toMatchObject({
        code: "42501",
      });
      await expect(
        users.sql.begin(async (tx) => {
          await tx`set local role anon`;
          await tx`select public.claim_push_token(${newToken()})`;
        }),
      ).rejects.toMatchObject({ code: "42501" });
    });

    it("remove o próprio aparelho e devolve 404 para o de outro usuário", async () => {
      const alice = await users.create();
      const bob = await users.create();
      const device = (await register(alice, newToken())).body as { id: string };

      await request(app.getHttpServer())
        .delete(`/v1/me/devices/${device.id}`)
        .set("Authorization", await bearer(bob))
        .expect(404);
      await request(app.getHttpServer())
        .delete(`/v1/me/devices/${device.id}`)
        .set("Authorization", await bearer(alice))
        .expect(204);
      await request(app.getHttpServer())
        .delete(`/v1/me/devices/${device.id}`)
        .set("Authorization", await bearer(alice))
        .expect(404);
    });

    it("valida token, plataforma e id", async () => {
      const userId = await users.create();
      const invalid = await register(userId, "nao-e-token", "symbian", 422);
      const paths = (invalid.body.error.details.issues as { path: string }[]).map((i) => i.path);
      expect(paths).toEqual(expect.arrayContaining(["expoPushToken", "platform"]));

      await request(app.getHttpServer())
        .delete("/v1/me/devices/nao-e-uuid")
        .set("Authorization", await bearer(userId))
        .expect(422);
    });
  });

  describe("preferências", () => {
    it("começam ligadas e o PATCH muda só o que veio", async () => {
      const userId = await users.create();
      const authorization = await bearer(userId);

      const initial = await request(app.getHttpServer())
        .get("/v1/me/notification-settings")
        .set("Authorization", authorization)
        .expect(200);
      expect(initial.body).toEqual({
        pushEnabled: true,
        emailEnabled: true,
        budgetAlertsEnabled: true,
        priceAlertsEnabled: true,
        unusualSpendingAlertsEnabled: true,
        updatedAt: expect.any(String),
      });

      const updated = await request(app.getHttpServer())
        .patch("/v1/me/notification-settings")
        .set("Authorization", authorization)
        .send({ emailEnabled: false })
        .expect(200);
      expect(updated.body).toMatchObject({ pushEnabled: true, emailEnabled: false });

      await request(app.getHttpServer())
        .patch("/v1/me/notification-settings")
        .set("Authorization", authorization)
        .send({})
        .expect(422);
    });
  });
});
