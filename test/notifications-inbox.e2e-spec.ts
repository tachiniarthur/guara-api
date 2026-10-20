import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Queue, QueueEvents } from "bullmq";
import request from "supertest";
import type { App } from "supertest/types";
import { AppConfig } from "@/config";
import { ServiceDatabase } from "@/infra/database";
import { QueueName } from "@/infra/queue";
import { HTTP_FETCH } from "@/integrations";
import { WorkerModule } from "@/worker.module";
import { DeliveryService } from "@/modules/notifications/delivery.service";
import { Notifier, type NotifyInput, sendJobId } from "@/modules/notifications/notifier.service";
import { UNREGISTERED_TOKEN, fixtureFetch } from "./utils/fixture-fetch";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

const priceAlert = (alertId: string): NotifyInput => ({
  type: "price_alert_triggered",
  data: { alertId, symbol: "PETR4", direction: "buy", targetPriceCents: 2900, priceCents: 2850 },
  dedupeKey: `price-alert:${alertId}`,
});

interface DeliveryRow {
  channel: string;
  status: string;
  skip_reason: string | null;
  provider_ref: unknown;
}

describe("notificações: inbox e entrega (e2e)", () => {
  const users = createUserFactory();
  const fake = fixtureFetch();
  const originalEnv = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
  };
  let app: INestApplication<App>;
  let auth: TestAuth;
  let worker: INestApplicationContext;
  let queue: Queue;
  let events: QueueEvents;
  let userId: string;
  let token: string;

  beforeAll(async () => {
    // E-mail "configurado" para o worker; o Resend é o falso.
    process.env.RESEND_API_KEY = "re_e2e";
    process.env.EMAIL_FROM = "Guará <avisos@guara.test>";
    ({ app, auth } = await createTestApp([[HTTP_FETCH, fake.fetchFn]]));
    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule],
    })
      .overrideProvider(HTTP_FETCH)
      .useValue(fake.fetchFn)
      .compile();
    worker = await moduleRef.createNestApplication({ logger: ["error"] }).init();
    const connection = { url: worker.get(AppConfig).get("REDIS_URL") };
    queue = new Queue(QueueName.NOTIFICATIONS, { connection, prefix: "guara" });
    events = new QueueEvents(QueueName.NOTIFICATIONS, { connection, prefix: "guara" });
    await events.waitUntilReady();

    userId = await users.create();
    token = await auth.sign({ sub: userId });
  });

  afterAll(async () => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await events.close();
    await queue.close();
    await worker.close();
    await app.close();
    await users.cleanup();
  });

  const http = (bearer = token) => ({
    get: (path: string) =>
      request(app.getHttpServer()).get(`/v1${path}`).set("Authorization", `Bearer ${bearer}`),
    post: (path: string, body?: object) =>
      request(app.getHttpServer())
        .post(`/v1${path}`)
        .set("Authorization", `Bearer ${bearer}`)
        .send(body),
    patch: (path: string, body: object) =>
      request(app.getHttpServer())
        .patch(`/v1${path}`)
        .set("Authorization", `Bearer ${bearer}`)
        .send(body),
  });

  /** Notifica como um job faria (conexão de serviço) e espera a entrega terminar. */
  async function notifyAndWait(forUser: string, input: NotifyInput) {
    const notifier = worker.get(Notifier);
    const result = await notifier.notify(worker.get(ServiceDatabase).db, forUser, input);
    if (result.created) {
      const job = await queue.getJob(sendJobId(result.id));
      await job!.waitUntilFinished(events, 10_000);
    }
    return result;
  }

  const deliveriesOf = (notificationId: string) =>
    users.sql<DeliveryRow[]>`
      select channel, status, skip_reason, provider_ref from public.notification_deliveries
      where notification_id = ${notificationId} order by channel
    `;

  it("entrega por push e e-mail, remove o token inválido e não duplica com a mesma chave", async () => {
    await http()
      .post("/me/devices", { expoPushToken: "ExponentPushToken[e2e-ok]", platform: "ios" })
      .expect(200);
    await http()
      .post("/me/devices", { expoPushToken: UNREGISTERED_TOKEN, platform: "android" })
      .expect(200);

    const first = await notifyAndWait(userId, priceAlert("a1"));
    expect(first.created).toBe(true);

    const [email, push] = await deliveriesOf(first.id);
    expect(push).toMatchObject({ channel: "push", status: "sent" });
    expect(push!.provider_ref).toEqual([
      {
        deviceId: expect.any(String) as string,
        ticketId: expect.stringMatching(/^ticket-/) as string,
      },
    ]);
    expect(email).toMatchObject({
      channel: "email",
      status: "sent",
      provider_ref: { emailId: "49a3999c-0ce1-4ea6-ab68-afcd6dc2e794" },
    });

    // O push saiu para os dois aparelhos com o texto pt-BR e os dados para abrir a tela.
    const sent = fake.requestsTo("exp.host").at(-1)!;
    expect(sent.body).toEqual([
      expect.objectContaining({
        to: "ExponentPushToken[e2e-ok]",
        title: "PETR4 chegou ao seu preço de compra",
        body: "PETR4 está cotado a R$ 28,50. Seu alerta de compra era em R$ 29,00.",
        data: expect.objectContaining({ notificationId: first.id, alertId: "a1" }) as object,
      }),
      expect.objectContaining({ to: UNREGISTERED_TOKEN }),
    ]);
    const mail = fake.requestsTo("api.resend.com").at(-1)!;
    expect(mail.headers["Idempotency-Key"]).toBe(`notification-${first.id}-email`);
    expect(mail.body).toMatchObject({
      from: "Guará <avisos@guara.test>",
      to: [`e2e-${userId}@guara.test`],
      subject: "PETR4 chegou ao seu preço de compra",
    });

    // DeviceNotRegistered no ticket: o aparelho saiu.
    const devices = await http().get("/me/devices").expect(200);
    expect((devices.body as { data: { platform: string }[] }).data.map((d) => d.platform)).toEqual([
      "ios",
    ]);

    // Mesma chave: devolve a mesma notificação e não enfileira de novo.
    const sendsBefore = fake.requestsTo("exp.host").length;
    const again = await notifyAndWait(userId, priceAlert("a1"));
    expect(again).toEqual({ id: first.id, created: false });
    expect(fake.requestsTo("exp.host")).toHaveLength(sendsBefore);
  });

  it("recibo com DeviceNotRegistered remove o aparelho", async () => {
    const result = await notifyAndWait(userId, priceAlert("a2"));
    const [, push] = await deliveriesOf(result.id);
    const [ticket] = push!.provider_ref as { ticketId: string }[];
    fake.unregisteredTickets.add(ticket!.ticketId);

    const [delivery] = await users.sql<{ id: string }[]>`
      select id from public.notification_deliveries
      where notification_id = ${result.id} and channel = 'push'
    `;
    await expect(worker.get(DeliveryService).checkReceipts(delivery!.id)).resolves.toEqual({
      checked: 1,
      removedDevices: 1,
    });
    await http().get("/me/devices").expect(200, { data: [] });
  });

  it("respeita a preferência da categoria", async () => {
    await http().patch("/me/notification-settings", { priceAlertsEnabled: false }).expect(200);
    const result = await notifyAndWait(userId, priceAlert("a3"));
    expect(await deliveriesOf(result.id)).toEqual([
      { channel: "email", status: "skipped", skip_reason: "category_disabled", provider_ref: null },
      { channel: "push", status: "skipped", skip_reason: "category_disabled", provider_ref: null },
    ]);
    await http().patch("/me/notification-settings", { priceAlertsEnabled: true }).expect(200);
  });

  it("inbox: lista paginada, contagem e leitura", async () => {
    const list = await http().get("/notifications?limit=2").expect(200);
    const page = list.body as {
      data: { id: string; title: string; readAt: null }[];
      nextCursor: string;
    };
    expect(page.data).toHaveLength(2);
    expect(page.data[0]!.title).toBe("PETR4 chegou ao seu preço de compra");
    expect(page.nextCursor).toEqual(expect.any(String));

    const next = await http().get(`/notifications?limit=2&cursor=${page.nextCursor}`).expect(200);
    const rest = next.body as { data: { id: string }[]; nextCursor: string | null };
    expect(rest.data).toHaveLength(1);
    expect(rest.nextCursor).toBeNull();
    const ids = [...page.data, ...rest.data].map((item) => item.id);
    expect(new Set(ids).size).toBe(3);

    await http().get("/notifications/unread-count").expect(200, { count: 3 });
    await http().post(`/notifications/${ids[0]}/read`).expect(204);
    await http().post(`/notifications/${ids[0]}/read`).expect(204);
    await http().get("/notifications/unread-count").expect(200, { count: 2 });
    const unread = await http().get("/notifications?unread=true").expect(200);
    expect((unread.body as { data: unknown[] }).data).toHaveLength(2);

    await http().post("/notifications/read-all").expect(204);
    await http().get("/notifications/unread-count").expect(200, { count: 0 });

    await http().get("/notifications?cursor=lixo").expect(422);
  });

  it("paginação não pula notificações criadas no mesmo instante", async () => {
    const sameInstant = await users.create();
    const notifier = worker.get(Notifier);
    // Mesma transação = mesmo now() (microssegundos iguais) para as cinco.
    await worker.get(ServiceDatabase).db.transaction(async (tx) => {
      for (let i = 0; i < 5; i += 1) {
        await notifier.notify(tx, sameInstant, { type: "test", data: {} });
      }
    });
    const bearer = await auth.sign({ sub: sameInstant });
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `&cursor=${cursor}` : "";
      const response = await http(bearer).get(`/notifications?limit=2${query}`).expect(200);
      const body = response.body as { data: { id: string }[]; nextCursor: string | null };
      seen.push(...body.data.map((item) => item.id));
      cursor = body.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it("um usuário não vê nem marca a notificação de outro", async () => {
    const other = await users.create();
    const otherToken = await auth.sign({ sub: other });
    const [mine] = await users.sql<{ id: string }[]>`
      select id from public.notifications where user_id = ${userId} limit 1
    `;
    await http(otherToken).get("/notifications").expect(200, { data: [], nextCursor: null });
    await http(otherToken).post(`/notifications/${mine!.id}/read`).expect(404);
  });

  it("push de teste fora de produção", async () => {
    await http()
      .post("/me/devices", { expoPushToken: "ExponentPushToken[e2e-test]", platform: "ios" })
      .expect(200);
    const response = await http().post("/notifications/test").expect(201);
    const { id } = response.body as { id: string };
    const job = await queue.getJob(sendJobId(id));
    await job!.waitUntilFinished(events, 10_000);
    expect(await deliveriesOf(id)).toEqual([
      expect.objectContaining({ channel: "push", status: "sent" }),
    ]);
    await request(app.getHttpServer()).post("/v1/notifications/test").expect(401);
  });
});
