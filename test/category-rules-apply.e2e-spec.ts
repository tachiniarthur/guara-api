import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { APPLY_RULE_DAYS } from "@/modules/categories/category-rule-applier";
import { addDaysToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

interface UberRow {
  id: string;
  occurred_on: string;
  category_id: string | null;
  category_source: string | null;
}

describe("reaplicar regra de categoria (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let rig: Awaited<ReturnType<typeof createSpendingRig>>;
  const cutoff = addDaysToDayKey(dayKeyInSaoPaulo(new Date()), -APPLY_RULE_DAYS);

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
      post: (path: string, body: object) =>
        request(server).post(path).set("Authorization", authorization).send(body),
    };
  }

  const ubersOf = (userId: string) =>
    users.sql<UberRow[]>`
      select id, occurred_on::text, category_id, category_source from public.transactions
      where user_id = ${userId} and merchant_key = 'uber' order by occurred_on desc, id
    `;

  it("muda os lançamentos dos últimos 90 dias, sem tocar na escolha à mão nem nos antigos", async () => {
    const userId = await users.create();
    await rig.seed(userId);
    const api = await as(userId);

    const before = await ubersOf(userId);
    const recent = before.filter((row) => row.occurred_on >= cutoff);
    const old = before.filter((row) => row.occurred_on < cutoff);
    expect(recent.length).toBeGreaterThan(2);
    expect(old.length).toBeGreaterThan(0);
    expect(before.every((row) => row.category_id === "transport")).toBe(true);

    // Uma escolha à mão no meio da janela: a regra não pode desfazer.
    const manualId = recent[1]!.id;
    await users.sql`
      update public.transactions set category_id = 'health', category_source = 'manual'
      where id = ${manualId}
    `;

    const rule = await api
      .post("/v1/category-rules", { categoryId: "leisure", matchType: "merchant", pattern: "Uber" })
      .expect(201);
    const ruleId = rule.body.id as string;

    const queued = await api.post(`/v1/category-rules/${ruleId}/apply`, {}).expect(202);
    expect(queued.body).toEqual({ queued: true });

    // O worker roda o job enfileirado (aqui chamado direto, como nos outros detectores).
    const result = await rig.processor.applyCategoryRule({ userId, ruleId });
    expect(result).toEqual({ matched: recent.length, updated: recent.length - 1 });

    const after = new Map((await ubersOf(userId)).map((row) => [row.id, row]));
    for (const row of recent) {
      const now = after.get(row.id)!;
      if (row.id === manualId) {
        expect(now).toMatchObject({ category_id: "health", category_source: "manual" });
      } else {
        expect(now).toMatchObject({ category_id: "leisure", category_source: "rule" });
      }
    }
    for (const row of old) {
      expect(after.get(row.id)).toMatchObject({
        category_id: row.category_id,
        category_source: row.category_source,
      });
    }
  });

  it("regra que não existe ou de outra conta: 404; o job de outra conta não muda nada", async () => {
    const owner = await users.create();
    const other = await users.create();
    const rule = await (
      await as(owner)
    )
      .post("/v1/category-rules", { categoryId: "leisure", matchType: "merchant", pattern: "Uber" })
      .expect(201);
    const ruleId = rule.body.id as string;

    const stranger = await as(other);
    const notFound = await stranger.post(`/v1/category-rules/${ruleId}/apply`, {}).expect(404);
    expect(notFound.body.error.code).toBe("NOT_FOUND");
    await stranger
      .post("/v1/category-rules/00000000-0000-4000-8000-000000000000/apply", {})
      .expect(404);

    // Job de uma regra que outra conta não tem: o worker procura pelo dono e não acha.
    await rig.seed(other);
    expect(await rig.processor.applyCategoryRule({ userId: other, ruleId })).toEqual({
      matched: 0,
      updated: 0,
    });
    expect((await ubersOf(other)).every((row) => row.category_id === "transport")).toBe(true);
  });

  it("exige login", async () => {
    await request(app.getHttpServer())
      .post("/v1/category-rules/00000000-0000-4000-8000-000000000000/apply")
      .expect(401);
  });
});
