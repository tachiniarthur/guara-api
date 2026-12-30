import { getQueueToken } from "@nestjs/bullmq";
import type { Queue } from "bullmq";
import { type DbExecutor, ServiceDatabase } from "@/infra/database";
import { QueueName, SpendingJob, type TransactionsSyncedJobData } from "@/infra/queue";
import { AccountsRepository } from "@/modules/accounts/accounts.repository";
import { AccountsService } from "@/modules/accounts/accounts.service";
import { ConnectionsRepository } from "@/modules/connections/connections.repository";
import { ConnectionsService } from "@/modules/connections/connections.service";
import { generateDevSeed } from "@/modules/transactions/dev-seed/generator";
import { TransactionsRepository } from "@/modules/transactions/transactions.repository";
import {
  type TransactionItem,
  TransactionsService,
} from "@/modules/transactions/transactions.service";
import { addMonthsToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { incomeEffect, spendingEffect } from "@/shared/spending";
import { createDevSeeder } from "./utils/dev-seed";
import { createUserFactory } from "./utils/test-app";

describe("contrato C1: contas, lançamentos e seed (e2e)", () => {
  const users = createUserFactory();
  let seeder: Awaited<ReturnType<typeof createDevSeeder>>;
  let db: ServiceDatabase;
  const transactions = new TransactionsService(new TransactionsRepository());
  const now = new Date();
  const today = dayKeyInSaoPaulo(now);

  beforeAll(async () => {
    seeder = await createDevSeeder();
    db = seeder.app.get(ServiceDatabase);
  });

  afterAll(async () => {
    await seeder?.close();
    await users.cleanup();
  });

  const run = <T>(fn: (tx: DbExecutor) => Promise<T>) => db.db.transaction((tx) => fn(tx));

  async function all(userId: string): Promise<TransactionItem[]> {
    const items: TransactionItem[] = [];
    let cursor: string | undefined;
    do {
      const page = await run((tx) => transactions.list(tx, userId, { limit: 50, cursor }));
      items.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return items;
  }

  it("seed: conexão, duas contas e os lançamentos do gerador, categorizados; rodar de novo recria", async () => {
    const userId = await users.create();
    const first = await seeder.seed(userId, now);
    const expected = generateDevSeed(today);
    expect(first.transactions).toBe(expected.transactions.length);
    expect(first.historyIds.length + first.recentIds.length).toBe(first.transactions);

    const again = await seeder.seed(userId, now);
    expect(again.connectionId).not.toBe(first.connectionId);
    const items = await all(userId);
    expect(items).toHaveLength(expected.transactions.length);
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);

    // Categorizado pelo C2: provedor e palavra-chave aparecem; nunca "other" por chute.
    const sources = new Set(items.map((item) => item.categorySource));
    expect([...sources]).toEqual(expect.arrayContaining(["provider", "keyword", null]));
    expect(items.some((item) => item.categoryId === "other")).toBe(false);
    expect(items.find((item) => item.description.includes("UBER"))?.categoryId).toBe("transport");

    // Lista em ordem: mais recente primeiro.
    const days = items.map((item) => item.occurredOn);
    expect([...days].sort().reverse()).toEqual(days);
  });

  it("jobs transactions-synced: histórico com firstSync e as últimas 2 semanas sem", async () => {
    const userId = await users.create();
    const result = await seeder.seed(userId, now);
    const queue = seeder.app.get<Queue>(getQueueToken(QueueName.SPENDING));
    const jobs = (await queue.getJobs(["waiting", "delayed", "prioritized"])).filter(
      (job) =>
        job.name === SpendingJob.TRANSACTIONS_SYNCED &&
        (job.data as TransactionsSyncedJobData).userId === userId,
    );
    const data = jobs.map((job) => job.data as TransactionsSyncedJobData);
    expect(data.find((item) => item.firstSync)?.transactionIds.sort()).toEqual(
      [...result.historyIds].sort(),
    );
    expect(data.find((item) => !item.firstSync)?.transactionIds.sort()).toEqual(
      [...result.recentIds].sort(),
    );
    await Promise.all(jobs.map((job) => job.remove()));
  });

  it("filtros da lista: período, conta, tipo e sem categoria", async () => {
    const userId = await users.create();
    const result = await seeder.seed(userId, now);
    const from = addMonthsToDayKey(today, -1);
    const page = await run((tx) =>
      transactions.list(tx, userId, {
        from,
        to: today,
        accountIds: [result.accountIds.card],
        kinds: ["purchase"],
        limit: 500,
      }),
    );
    expect(page.data.length).toBeGreaterThan(0);
    expect(
      page.data.every(
        (item) =>
          item.occurredOn >= from &&
          item.accountId === result.accountIds.card &&
          item.kind === "purchase",
      ),
    ).toBe(true);

    const uncategorized = await run((tx) =>
      transactions.list(tx, userId, { categoryIds: [null], limit: 500 }),
    );
    expect(uncategorized.data.length).toBeGreaterThan(0);
    expect(uncategorized.data.every((item) => item.categoryId === null)).toBe(true);
  });

  it("totais: por categoria e por mês batem com a regra de shared/spending", async () => {
    const userId = await users.create();
    await seeder.seed(userId, now);
    const items = await all(userId);

    const monthStart = `${today.slice(0, 7)}-01`;
    const sums = await run((tx) =>
      transactions.sumsByCategory(tx, userId, { from: monthStart, to: today }),
    );
    const expected = new Map<string | null, number>();
    for (const item of items.filter((tx) => tx.occurredOn >= monthStart)) {
      const effect = spendingEffect(item);
      if (effect !== 0)
        expected.set(item.categoryId, (expected.get(item.categoryId) ?? 0) + effect);
    }
    expect(new Map(sums.map((row) => [row.categoryId, row.spentCents]))).toEqual(expected);
    expect(sums.map((row) => row.spentCents)).toEqual(
      [...sums.map((row) => row.spentCents)].sort((a, b) => b - a),
    );

    const months = await run((tx) => transactions.monthlyTotals(tx, userId, { months: 6, now }));
    expect(months).toHaveLength(6);
    expect(months.at(-1)!.month).toBe(today.slice(0, 7));
    for (const month of months) {
      const inMonth = items.filter((item) => item.occurredOn.startsWith(month.month));
      expect(month.spentCents).toBe(
        inMonth.reduce((total, item) => total + spendingEffect(item), 0),
      );
      expect(month.incomeCents).toBe(
        inMonth.reduce((total, item) => total + incomeEffect(item), 0),
      );
    }
    // Salário entra todo mês completo; transferência própria e fatura ficam fora.
    expect(months[months.length - 2]!.incomeCents).toBe(650_000);
  });

  it("saldos e resumo das conexões", async () => {
    const userId = await users.create();
    await seeder.seed(userId, now);
    const expected = generateDevSeed(today).balances;

    const balances = await run((tx) =>
      new AccountsService(new AccountsRepository()).balances(tx, userId),
    );
    expect(balances?.accounts.map((account) => account.type)).toEqual(["checking", "credit_card"]);
    expect(balances).toMatchObject({
      totalCents: expected.checking,
      cardBillsCents: expected.card,
    });

    const summary = await run((tx) =>
      new ConnectionsService(new ConnectionsRepository()).summary(tx, userId),
    );
    expect(summary).toMatchObject({ connected: 1, needsAttention: 0 });
    expect(summary.byStatus.active).toBe(1);

    const empty = await users.create();
    await expect(
      run((tx) => new AccountsService(new AccountsRepository()).balances(tx, empty)),
    ).resolves.toBeNull();
    await expect(
      run((tx) => new ConnectionsService(new ConnectionsRepository()).summary(tx, empty)),
    ).resolves.toMatchObject({
      connected: 0,
      nextConsentExpiresAt: null,
    });
  });

  it("setCategory: escolha à mão vence; regra não sobrescreve a escolha à mão", async () => {
    const userId = await users.create();
    await seeder.seed(userId, now);
    const [uber, other] = (await all(userId)).filter((item) => item.description.includes("UBER"));
    await expect(
      run((tx) => transactions.setCategory(tx, userId, [uber!.id], "leisure", "manual")),
    ).resolves.toBe(1);
    await expect(
      run((tx) => transactions.setCategory(tx, userId, [uber!.id, other!.id], "food", "rule")),
    ).resolves.toBe(1);
    const after = new Map((await all(userId)).map((item) => [item.id, item]));
    expect(after.get(uber!.id)).toMatchObject({ categoryId: "leisure", categorySource: "manual" });
    expect(after.get(other!.id)).toMatchObject({ categoryId: "food", categorySource: "rule" });

    // De outro usuário, nada muda.
    const intruder = await users.create();
    await expect(
      run((tx) => transactions.setCategory(tx, intruder, [other!.id], "pets", "manual")),
    ).resolves.toBe(0);
  });

  it("RLS: guara_api não lê nem aponta lançamento para conta de outro usuário", async () => {
    const victim = await users.create();
    const attacker = await users.create();
    const { accountIds } = await seeder.seed(victim, now);

    const asApi = <T>(userId: string, fn: (tx: typeof users.sql) => Promise<T>) =>
      users.sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
        await tx`set local role guara_api`;
        return fn(tx as unknown as typeof users.sql);
      });

    const seen = await asApi(
      attacker,
      (tx) => tx`select count(*)::int as n from public.transactions`,
    );
    expect(seen[0]).toEqual({ n: 0 });

    const denied = await asApi(
      attacker,
      (tx) => tx`
        insert into public.transactions
          (user_id, account_id, provider_transaction_id, occurred_on, amount_cents, direction, kind, description)
        values (${attacker}, ${accountIds.checking}, 'x', current_date, 100, 'debit', 'purchase', 'x')
      `,
    ).catch((error: { code: string }) => error.code);
    expect(denied).toBe("42501");
  });
});
