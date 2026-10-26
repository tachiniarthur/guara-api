import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { ServiceDatabase } from "@/infra/database";
import { SpendingProcessor } from "@/modules/spending/spending.processor";
import { SubscriptionsDetector } from "@/modules/subscriptions/subscriptions-detector";
import { SubscriptionsRepository } from "@/modules/subscriptions/subscriptions.repository";
import { TransactionsService } from "@/modules/transactions/transactions.service";
import { createDevSeeder } from "./utils/dev-seed";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

interface SubscriptionBody {
  id: string;
  name: string;
  detectedName: string;
  amountCents: number;
  monthlyAmountCents: number;
  priceIncrease: { previousAmountCents: number; changedOn: string; pct: string } | null;
  status: string;
  source: string;
}

describe("assinaturas (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let seeder: Awaited<ReturnType<typeof createDevSeeder>>;
  let processor: SpendingProcessor;

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
    seeder = await createDevSeeder();
    // O processor sem o worker do BullMQ: o teste chama o job direto, sem disputar a fila.
    const transactions = new TransactionsService();
    processor = new SpendingProcessor(
      seeder.app.get(ServiceDatabase),
      transactions,
      new SubscriptionsDetector(transactions, new SubscriptionsRepository()),
    );
  });

  afterAll(async () => {
    await app?.close();
    await seeder?.close();
    await users.cleanup();
  });

  /** Seed + os dois `transactions-synced`, como o sync faria. */
  async function seededUser() {
    const userId = await users.create();
    const seed = await seeder.seed(userId);
    await processor.transactionsSynced({
      userId,
      transactionIds: seed.historyIds,
      firstSync: true,
    });
    await processor.transactionsSynced({
      userId,
      transactionIds: seed.recentIds,
      firstSync: false,
    });
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    const server = app.getHttpServer();
    return {
      userId,
      api: {
        get: (path: string) => request(server).get(path).set("Authorization", authorization),
        post: (path: string, body: object) =>
          request(server).post(path).set("Authorization", authorization).send(body),
        patch: (path: string, body: object) =>
          request(server).patch(path).set("Authorization", authorization).send(body),
        delete: (path: string) => request(server).delete(path).set("Authorization", authorization),
      },
    };
  }

  it("detecta as assinaturas do seed, com os aumentos de preço, e deixa o mercado e o aluguel de fora", async () => {
    const { api } = await seededUser();
    const response = await api.get("/v1/subscriptions").expect(200);
    const items = response.body.data as SubscriptionBody[];
    const byName = new Map(items.map((item) => [item.name, item]));

    expect(byName.get("Netflix")).toMatchObject({
      amountCents: 4_490,
      status: "active",
      source: "detected",
      priceIncrease: { previousAmountCents: 3_990, pct: "12.53" },
    });
    expect(byName.get("Smart Fit")).toMatchObject({
      amountCents: 11_990,
      priceIncrease: { previousAmountCents: 9_990 },
    });
    expect(byName.get("Spotify")).toMatchObject({ amountCents: 2_190, priceIncrease: null });
    // Mercado semanal, aluguel (moradia), conta de luz variando e gastos soltos não entram.
    for (const name of ["Pão de Açúcar", "Imobiliária Centro", "Enel", "Uber", "iFood"]) {
      expect(byName.has(name)).toBe(false);
    }
    expect(response.body.monthlyTotalCents).toBe(
      items
        .filter((item) => item.status === "active")
        .reduce((t, i) => t + i.monthlyAmountCents, 0),
    );
  });

  it("ignorar: some da lista e não volta numa nova detecção; renomear mantém o nome detectado", async () => {
    const { userId, api } = await seededUser();
    const items = (await api.get("/v1/subscriptions").expect(200)).body.data as SubscriptionBody[];
    const spotify = items.find((item) => item.name === "Spotify")!;
    const netflix = items.find((item) => item.name === "Netflix")!;

    await api.patch(`/v1/subscriptions/${spotify.id}`, { status: "ignored" }).expect(200);
    const renamed = await api
      .patch(`/v1/subscriptions/${netflix.id}`, { name: "Netflix da família", confirmed: true })
      .expect(200);
    expect(renamed.body).toMatchObject({
      name: "Netflix da família",
      detectedName: "Netflix",
      confirmed: true,
    });

    // Detecção de novo (outro sync): a ignorada continua ignorada; o nome dado continua.
    const seed = await seeder.seed(userId);
    await processor.transactionsSynced({
      userId,
      transactionIds: seed.recentIds,
      firstSync: false,
    });
    await processor.transactionsSynced({
      userId,
      transactionIds: seed.historyIds,
      firstSync: true,
    });
    const after = (await api.get("/v1/subscriptions").expect(200)).body.data as SubscriptionBody[];
    expect(after.some((item) => item.detectedName === "Spotify")).toBe(false);
    expect(after.find((item) => item.detectedName === "Netflix")?.name).toBe("Netflix da família");
    const ignored = await api.get("/v1/subscriptions?status=ignored").expect(200);
    expect((ignored.body.data as SubscriptionBody[]).map((item) => item.detectedName)).toEqual([
      "Spotify",
    ]);

    // Detectada: valor vem dos lançamentos (422) e não se apaga (409).
    await api.patch(`/v1/subscriptions/${netflix.id}`, { amountCents: 1 }).expect(422);
    await api.delete(`/v1/subscriptions/${netflix.id}`).expect(409);
  });

  it("manual: cadastro, nome repetido, edição, anual no total por mês e exclusão", async () => {
    const { api } = await seededUser();
    const before = (await api.get("/v1/subscriptions").expect(200)).body
      .monthlyTotalCents as number;

    const created = await api
      .post("/v1/subscriptions", {
        name: "Jornal Digital",
        amountCents: 23_880,
        period: "yearly",
        nextChargeOn: "2027-03-01",
        categoryId: "subscriptions",
      })
      .expect(201);
    expect(created.body).toMatchObject({
      source: "manual",
      monthlyAmountCents: 1_990,
      confirmed: true,
    });
    await api
      .post("/v1/subscriptions", { name: "JORNAL digital", amountCents: 100, period: "monthly" })
      .expect(409);
    await api
      .post("/v1/subscriptions", {
        name: "X",
        amountCents: 100,
        period: "monthly",
        categoryId: "nope",
      })
      .expect(422);

    const list = await api.get("/v1/subscriptions").expect(200);
    expect(list.body.monthlyTotalCents).toBe(before + 1_990);

    const updated = await api
      .patch(`/v1/subscriptions/${created.body.id}`, { amountCents: 12_000, period: "monthly" })
      .expect(200);
    expect(updated.body).toMatchObject({ amountCents: 12_000, monthlyAmountCents: 12_000 });

    await api.delete(`/v1/subscriptions/${created.body.id}`).expect(204);
    await api.delete(`/v1/subscriptions/${created.body.id}`).expect(404);
  });

  it("outra conta não vê nem altera as assinaturas", async () => {
    const owner = await seededUser();
    const [first] = (await owner.api.get("/v1/subscriptions").expect(200)).body
      .data as SubscriptionBody[];
    const other = await users.create();
    const authorization = `Bearer ${await auth.sign({ sub: other })}`;
    const list = await request(app.getHttpServer())
      .get("/v1/subscriptions")
      .set("Authorization", authorization)
      .expect(200);
    expect(list.body).toEqual({ data: [], monthlyTotalCents: 0 });
    await request(app.getHttpServer())
      .patch(`/v1/subscriptions/${first!.id}`)
      .set("Authorization", authorization)
      .send({ status: "ignored" })
      .expect(404);
  });
});
