import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { incomeEffect, spendingEffect } from "@/shared/spending";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

interface AccountBody {
  id: string;
  type: string;
  name: string;
  balanceCents: number | null;
  creditLimitCents: number | null;
  availableCreditCents: number | null;
  creditUsedPct: string | null;
  connectionStatus: string;
}

describe("contas e cartões (e2e)", () => {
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

  /** GET como o usuário, conferindo o status (assinar o token é assíncrono). */
  const get = async (userId: string, path: string, status: number) =>
    request(app.getHttpServer())
      .get(path)
      .set("Authorization", `Bearer ${await auth.sign({ sub: userId })}`)
      .expect(status);

  it("sem banco: lista vazia e totais null, não zero", async () => {
    const response = await get(await users.create(), "/v1/accounts", 200);
    expect(response.body).toEqual({
      hasAccounts: false,
      totalCents: null,
      cardBillsCents: null,
      data: [],
    });
  });

  it("com o seed: conta antes do cartão, saldos, fatura e limite disponível", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    const { body } = await get(userId, "/v1/accounts", 200);
    const [checking, card] = body.data as AccountBody[];
    expect(body.hasAccounts).toBe(true);
    expect(checking).toMatchObject({
      type: "checking",
      creditLimitCents: null,
      availableCreditCents: null,
      connectionStatus: "active",
    });
    expect(body.totalCents).toBe(checking!.balanceCents);
    expect(card).toMatchObject({ type: "credit_card", creditLimitCents: 800_000 });
    expect(body.cardBillsCents).toBe(card!.balanceCents);
    expect(card!.availableCreditCents).toBe(800_000 - card!.balanceCents!);
    expect(card!.creditUsedPct).toMatch(/^\d+\.\d{2}$/);
  });

  it("detalhe: movimento do mês igual aos lançamentos da conta e os 5 mais recentes", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    const list = (await get(userId, "/v1/accounts", 200)).body.data as AccountBody[];
    const card = list.find((account) => account.type === "credit_card")!;
    const { body } = await get(userId, `/v1/accounts/${card.id}`, 200);

    const month = dayKeyInSaoPaulo(new Date()).slice(0, 7);
    const rows = await users.sql<
      { amount_cents: number; direction: "debit" | "credit"; kind: never }[]
    >`
      select amount_cents::int as amount_cents, direction, kind from public.transactions
      where account_id = ${card.id} and to_char(occurred_on, 'YYYY-MM') = ${month}
    `;
    const items = rows.map((row) => ({
      amountCents: row.amount_cents,
      direction: row.direction,
      kind: row.kind,
    }));
    expect(body).toMatchObject({
      id: card.id,
      month,
      monthSpentCents: items.reduce((total, item) => total + spendingEffect(item), 0),
      monthIncomeCents: items.reduce((total, item) => total + incomeEffect(item), 0),
    });
    const recent = body.recentTransactions as Array<{ accountId: string; occurredOn: string }>;
    expect(recent).toHaveLength(5);
    expect(recent.every((item) => item.accountId === card.id)).toBe(true);
    expect(recent.map((item) => item.occurredOn)).toEqual(
      [...recent.map((item) => item.occurredOn)].sort().reverse(),
    );
  });

  it("conexão revogada some da lista; conta de outro usuário é 404", async () => {
    const owner = await users.create();
    await rig.seed(owner);
    const list = (await get(owner, "/v1/accounts", 200)).body.data as AccountBody[];
    await get(await users.create(), `/v1/accounts/${list[0]!.id}`, 404);

    await users.sql`update public.bank_connections set status = 'revoked' where user_id = ${owner}`;
    const after = (await get(owner, "/v1/accounts", 200)).body;
    expect(after).toMatchObject({ hasAccounts: false, data: [] });
    await get(owner, `/v1/accounts/${list[0]!.id}`, 404);
  });

  it("exige login", async () => {
    await request(app.getHttpServer()).get("/v1/accounts").expect(401);
  });
});
