import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { AuthAdminClient, MalvoClient, StorageClient } from "@/integrations";
import { InMemoryStorageClient } from "@/integrations/storage/testing";
import { REPORTS_BUCKET } from "@/modules/reports/report-files";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

describe("exclusão de conta (e2e)", () => {
  const users = createUserFactory();
  const storage = new InMemoryStorageClient();
  const malvo = { deleteItem: jest.fn((_itemId: string) => Promise.resolve()) };
  // O Auth falso apaga o usuário de verdade no banco local, como o Supabase faria.
  const authAdmin = {
    deleteUser: jest.fn(async (userId: string) => {
      await users.sql`delete from auth.users where id = ${userId}`;
    }),
  };
  let app: INestApplication<App>;
  let auth: TestAuth;
  let rig: Awaited<ReturnType<typeof createSpendingRig>>;

  beforeAll(async () => {
    ({ app, auth } = await createTestApp([
      [StorageClient, storage],
      [MalvoClient, malvo],
      [AuthAdminClient, authAdmin],
    ]));
    rig = await createSpendingRig();
  });

  beforeEach(() => {
    malvo.deleteItem.mockClear();
    authAdmin.deleteUser.mockClear();
  });

  afterAll(async () => {
    await app?.close();
    await rig?.close();
    await users.cleanup();
  });

  const deleteMe = async (userId: string, body: object) =>
    request(app.getHttpServer())
      .delete("/v1/me")
      .set("Authorization", `Bearer ${await auth.sign({ sub: userId })}`)
      .send(body);

  /** Usuário com o seed, uma conexão da Malvo, um teto e um arquivo de relatório. */
  async function populated() {
    const userId = await users.create();
    await rig.seed(userId);
    await users.sql`
      insert into public.bank_connections (user_id, provider, provider_item_id, institution_name)
      values (${userId}, 'malvo', ${`item-${userId}`}, 'Banco Malvo')
    `;
    await request(app.getHttpServer())
      .post("/v1/budgets")
      .set("Authorization", `Bearer ${await auth.sign({ sub: userId })}`)
      .send({ categoryId: null, limitCents: 100_000 })
      .expect(201);
    await storage.upload(REPORTS_BUCKET, `${userId}/r.csv`, Buffer.from("a"), "text/csv");
    return userId;
  }

  const rowsOf = async (userId: string) => {
    const [row] = await users.sql<[{ users: number; transactions: number; budgets: number }]>`
      select
        (select count(*)::int from auth.users where id = ${userId}) as users,
        (select count(*)::int from public.transactions where user_id = ${userId}) as transactions,
        (select count(*)::int from public.budgets where user_id = ${userId}) as budgets
    `;
    return row;
  };

  it("pede a confirmação explícita", async () => {
    const userId = await users.create();
    expect((await deleteMe(userId, {})).status).toBe(422);
    expect((await deleteMe(userId, { confirm: false })).status).toBe(422);
    expect((await rowsOf(userId)).users).toBe(1);
    expect(authAdmin.deleteUser).not.toHaveBeenCalled();
  });

  it("revoga na Malvo, apaga os arquivos e o usuário; os dados somem em cascata", async () => {
    const userId = await populated();
    const other = await populated();

    expect((await deleteMe(userId, { confirm: true })).status).toBe(204);
    // Só a conexão da Malvo é revogada (a do seed é o banco falso).
    expect(malvo.deleteItem.mock.calls).toEqual([[`item-${userId}`]]);
    expect(authAdmin.deleteUser).toHaveBeenCalledWith(userId);
    expect(await rowsOf(userId)).toEqual({ users: 0, transactions: 0, budgets: 0 });
    expect(storage.paths(REPORTS_BUCKET).filter((p) => p.startsWith(userId))).toEqual([]);

    // A outra conta continua inteira.
    expect(await rowsOf(other)).toMatchObject({ users: 1, budgets: 1 });
    expect(storage.paths(REPORTS_BUCKET)).toContain(`${other}/r.csv`);
  });

  it("arquivo gravado pelo worker durante a exclusão também some", async () => {
    const userId = await populated();
    const path = `${userId}/atrasado.csv`;
    authAdmin.deleteUser.mockImplementationOnce(async (id) => {
      await storage.upload(REPORTS_BUCKET, path, Buffer.from("b"), "text/csv");
      await users.sql`delete from auth.users where id = ${id}`;
    });
    expect((await deleteMe(userId, { confirm: true })).status).toBe(204);
    expect(storage.paths(REPORTS_BUCKET)).not.toContain(path);
  });

  it("Malvo fora do ar: 503 e nada é apagado", async () => {
    const userId = await populated();
    malvo.deleteItem.mockRejectedValueOnce(new Error("malvo fora"));
    const res = await deleteMe(userId, { confirm: true });
    expect(res.status).toBe(503);
    expect(res.body.error.message).toContain("tente de novo");
    expect(authAdmin.deleteUser).not.toHaveBeenCalled();
    expect((await rowsOf(userId)).users).toBe(1);
    expect(storage.paths(REPORTS_BUCKET)).toContain(`${userId}/r.csv`);
  });

  it("Auth fora do ar: 503 e o usuário continua (tentar de novo termina)", async () => {
    const userId = await populated();
    authAdmin.deleteUser.mockRejectedValueOnce(new Error("auth fora"));
    expect((await deleteMe(userId, { confirm: true })).status).toBe(503);
    expect((await rowsOf(userId)).users).toBe(1);

    expect((await deleteMe(userId, { confirm: true })).status).toBe(204);
    expect((await rowsOf(userId)).users).toBe(0);
  });

  it("exige login", async () => {
    await request(app.getHttpServer()).delete("/v1/me").send({ confirm: true }).expect(401);
  });
});
