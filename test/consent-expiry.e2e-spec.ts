import { Test, type TestingModule } from "@nestjs/testing";
import { HTTP_FETCH } from "@/integrations";
import { ConsentExpiryService } from "@/modules/connections/consent-expiry.service";
import { daysUntil } from "@/shared/connections";
import { WorkerModule } from "@/worker.module";
import { fixtureFetch } from "./utils/fixture-fetch";
import { createSpendingRig } from "./utils/spending";
import { createUserFactory } from "./utils/test-app";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("aviso de consentimento vencendo (e2e)", () => {
  const users = createUserFactory();
  let worker: TestingModule;
  let consents: ConsentExpiryService;
  let rig: Awaited<ReturnType<typeof createSpendingRig>>;

  beforeAll(async () => {
    // Só compila o worker: sem `init()`, nenhum processor consome as filas.
    worker = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(HTTP_FETCH)
      .useValue(fixtureFetch().fetchFn)
      .compile();
    consents = worker.get(ConsentExpiryService);
    rig = await createSpendingRig();
  });

  afterAll(async () => {
    await worker?.close();
    await rig?.close();
    await users.cleanup();
  });

  const connectionOf = async (userId: string) =>
    (
      await users.sql<{ id: string; status: string }[]>`
        select id, status from public.bank_connections where user_id = ${userId}
      `
    )[0]!;

  const noticesOf = (userId: string) =>
    users.sql<{ type: string; title: string; data: { daysLeft: number; connectionId: string } }[]>`
      select type, title, data from public.notifications
      where user_id = ${userId} and type like 'consent_%' order by created_at, id
    `;

  /** Muda o vencimento (e o status) da conexão do seed; devolve o novo vencimento. */
  const expireIn = async (userId: string, ms: number, status = "active") => {
    const expiresAt = new Date(Date.now() + ms);
    await users.sql`
      update public.bank_connections set consent_expires_at = ${expiresAt}, status = ${status}
      where user_id = ${userId}
    `;
    return expiresAt;
  };

  it("longe do vencimento: nada muda", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    await consents.run();
    expect((await connectionOf(userId)).status).toBe("active");
    expect(await noticesOf(userId)).toEqual([]);
  });

  it("vencendo em 5 dias: expiring e um aviso só, mesmo rodando de novo", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    const expiresAt = await expireIn(userId, 5 * DAY_MS + 60_000);
    // 5 ou 6 dias de calendário, conforme a hora do dia em São Paulo.
    const days = daysUntil(expiresAt, new Date());
    const connection = await connectionOf(userId);

    await consents.run();
    await consents.run();
    expect((await connectionOf(userId)).status).toBe("expiring");
    const notices = await noticesOf(userId);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      type: "consent_expiring",
      title: expect.stringMatching(new RegExp(`vence em ${days} dias$`)),
      data: { connectionId: connection.id, daysLeft: days },
    });
  });

  it("vencido: expired e o aviso de vencido; renovar e vencer de novo avisa de novo", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    await expireIn(userId, 3 * DAY_MS);
    await consents.run();
    await expireIn(userId, -60_000, "expiring");
    await consents.run();
    expect((await connectionOf(userId)).status).toBe("expired");
    expect((await noticesOf(userId)).map((n) => n.type)).toEqual([
      "consent_expiring",
      "consent_expired",
    ]);

    // Renovado (E01): novo vencimento daqui a 2 dias avisa outra vez.
    await expireIn(userId, 2 * DAY_MS);
    await consents.run();
    expect((await noticesOf(userId)).map((n) => n.type)).toEqual([
      "consent_expiring",
      "consent_expired",
      "consent_expiring",
    ]);
  });

  it("conexão revogada não é avisada", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    await expireIn(userId, DAY_MS, "revoked");
    await consents.run();
    expect((await connectionOf(userId)).status).toBe("revoked");
    expect(await noticesOf(userId)).toEqual([]);
  });
});
