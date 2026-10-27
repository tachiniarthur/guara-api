import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

interface AnomalyBody {
  id: string;
  reasons: string[];
  status: string;
  guidance: string | null;
  transaction: { description: string; amountCents: number; occurredOn: string };
}

describe("compras fora do padrão (e2e)", () => {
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
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    const server = app.getHttpServer();
    return {
      get: (path: string) => request(server).get(path).set("Authorization", authorization),
      patch: (path: string, body: object) =>
        request(server).patch(path).set("Authorization", authorization).send(body),
    };
  }

  it("as três compras fora do padrão do seed (valor, madrugada, categoria nova), nenhuma do histórico", async () => {
    const userId = await users.create();
    const seed = await rig.seedAndSync(userId);
    const api = await as(userId);

    const response = await api.get("/v1/anomalies").expect(200);
    const items = response.body.data as AnomalyBody[];
    const summary = items
      .map((item) => [item.transaction.description, item.reasons])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    expect(summary).toEqual([
      ["IFOOD *RESTAURANTE SABOR", ["night"]],
      ["PETZ PET SHOP", ["new_category"]],
      ["SUPERMERCADO PAO DE ACUCAR", ["amount"]],
    ]);
    expect(items.every((item) => item.status === "pending" && item.guidance === null)).toBe(true);
    // Só lançamentos das últimas 2 semanas (o histórico veio com firstSync: true).
    const recent = new Set(seed.recentIds);
    const flagged = await users.sql<{ transaction_id: string }[]>`
      select transaction_id from public.unusual_transactions where user_id = ${userId}
    `;
    expect(flagged.every((row) => recent.has(row.transaction_id))).toBe(true);

    const notifications = await users.sql<{ title: string }[]>`
      select title from public.notifications
      where user_id = ${userId} and type = 'unusual_transaction' order by title
    `;
    expect(notifications.map((row) => row.title)).toEqual([
      "Compra fora do padrão: R$ 1.800,00 em Pão de Açúcar",
      "Compra fora do padrão: R$ 450,00 em Petz",
      "Compra fora do padrão: R$ 89,00 em iFood",
    ]);

    // O mesmo job de novo não marca nem avisa de novo.
    await rig.processor.transactionsSynced({
      userId,
      transactionIds: seed.recentIds,
      firstSync: false,
    });
    expect((await api.get("/v1/anomalies").expect(200)).body.data).toHaveLength(3);
    const again = await users.sql<{ n: number }[]>`
      select count(*)::int as n from public.notifications
      where user_id = ${userId} and type = 'unusual_transaction'
    `;
    expect(again[0]!.n).toBe(3);
  });

  it("responder: reconheço e não reconheço (com orientação); filtro por status; outra conta 404", async () => {
    const userId = await users.create();
    await rig.seedAndSync(userId);
    const api = await as(userId);
    const [first, second] = (await api.get("/v1/anomalies").expect(200)).body.data as AnomalyBody[];

    const recognized = await api
      .patch(`/v1/anomalies/${first!.id}`, { status: "recognized" })
      .expect(200);
    expect(recognized.body).toMatchObject({ status: "recognized", guidance: null });
    expect(recognized.body.resolvedAt).toEqual(expect.any(String));

    const denied = await api
      .patch(`/v1/anomalies/${second!.id}`, { status: "not_recognized" })
      .expect(200);
    expect(denied.body.status).toBe("not_recognized");
    expect(denied.body.guidance).toContain("fale com o seu banco");

    const pending = await api.get("/v1/anomalies?status=pending").expect(200);
    expect(pending.body.data).toHaveLength(1);
    await api.patch(`/v1/anomalies/${first!.id}`, { status: "pending" }).expect(422);

    const other = await as(await users.create());
    expect((await other.get("/v1/anomalies").expect(200)).body.data).toEqual([]);
    await other.patch(`/v1/anomalies/${first!.id}`, { status: "recognized" }).expect(404);
  });

  it("aviso desligado nas preferências: fica na inbox, sem push nem e-mail", async () => {
    const userId = await users.create();
    await users.sql`
      insert into public.notification_settings (user_id, unusual_spending_alerts_enabled)
      values (${userId}, false)
    `;
    await rig.seedAndSync(userId);
    const [row] = await users.sql<{ notification_id: string }[]>`
      select notification_id from public.unusual_transactions where user_id = ${userId} limit 1
    `;
    await rig.delivery.deliver(row!.notification_id, false);
    const deliveries = await users.sql<{ status: string; skip_reason: string | null }[]>`
      select status, skip_reason from public.notification_deliveries
      where notification_id = ${row!.notification_id}
    `;
    expect(deliveries.length).toBeGreaterThan(0);
    expect(
      deliveries.every((d) => d.status === "skipped" && d.skip_reason === "category_disabled"),
    ).toBe(true);
  });

  it("preferência nova aparece e muda em /v1/me/notification-settings", async () => {
    const api = await as(await users.create());
    const initial = await api.get("/v1/me/notification-settings").expect(200);
    expect(initial.body.unusualSpendingAlertsEnabled).toBe(true);
    const updated = await api
      .patch("/v1/me/notification-settings", { unusualSpendingAlertsEnabled: false })
      .expect(200);
    expect(updated.body.unusualSpendingAlertsEnabled).toBe(false);
  });
});
