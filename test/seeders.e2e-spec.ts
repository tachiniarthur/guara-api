import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { App } from "supertest/types";
import { createAuthUser, deleteAuthUser, findAuthUserId } from "@/database/seeders/auth-users";
import { BankingSeeder } from "@/database/seeders/banking.seeder";
import { createRandom } from "@/database/seeders/data/random";
import { generateDemoPortfolio } from "@/database/seeders/data/portfolio";
import { findPersona } from "@/database/seeders/data/personas";
import { runSeeders } from "@/database/seeders/run-seeders";
import { SeedModule } from "@/database/seeders/seed.module";
import { ServiceDatabase } from "@/infra/database";
import { HTTP_FETCH } from "@/integrations";
import { snapshotCatalog } from "./utils/catalog";
import { fixtureFetch } from "./utils/fixture-fetch";
import { type TestAuth, createTestApp, createUserFactory, apiAs } from "./utils/test-app";

/** Todos os ativos que o `AssetCatalogSeeder` grava no catálogo global. */
const SEEDED_SYMBOLS = generateDemoPortfolio("2026-11-06", createRandom(1)).catalog.map(
  (entry) => entry.symbol,
);

describe("seeders (pnpm db:seed) (e2e)", () => {
  const users = createUserFactory();
  let seedApp: INestApplicationContext;
  let app: INestApplication<App>;
  let auth: TestAuth;
  let savedRates: Record<string, unknown>[] = [];
  let catalog: Awaited<ReturnType<typeof snapshotCatalog>>;

  beforeAll(async () => {
    savedRates = await users.sql`select * from public.reference_rates`;
    catalog = await snapshotCatalog(users.sql, SEEDED_SYMBOLS);
    const moduleRef = await Test.createTestingModule({ imports: [SeedModule] })
      .overrideProvider(HTTP_FETCH)
      .useValue(fixtureFetch().fetchFn)
      .compile();
    seedApp = await moduleRef.createNestApplication({ logger: ["error"] }).init();
    ({ app, auth } = await createTestApp([[HTTP_FETCH, fixtureFetch().fetchFn]]));
  });

  afterAll(async () => {
    await seedApp?.close();
    await app?.close();
    await users.sql`delete from public.reference_rates`;
    for (const row of savedRates) {
      await users.sql`insert into public.reference_rates ${users.sql(row)}`;
    }
    await catalog?.restore();
    await users.cleanup();
  });

  async function as(userId: string) {
    const api = await apiAs(app, auth, userId);
    return (path: string) => api.get(path).expect(200);
  }

  async function counts(userId: string) {
    const get = await as(userId);
    return {
      accounts: (await get("/v1/accounts")).body.data.length,
      positions: (await get("/v1/investments/positions")).body.data.length,
      belongings: (await get("/v1/belongings")).body.data.length,
      goals: (await get("/v1/goals")).body.data.length,
      budgets: (await get("/v1/budgets")).body.data.length,
      alerts: (await get("/v1/price-alerts")).body.data.length,
      simulations: (await get("/v1/simulations")).body.data.length,
    };
  }

  it("DatabaseSeeder: preenche tudo o que as telas leem pela API", async () => {
    const userId = await users.create({ plan: null });
    await runSeeders(seedApp, { userId, seed: 42 });
    const seeded = await counts(userId);
    expect(seeded.accounts).toBe(5);
    expect(seeded.positions).toBeGreaterThanOrEqual(14);
    expect(seeded.belongings).toBeGreaterThanOrEqual(2);
    expect(seeded.goals).toBe(5);
    expect(seeded.budgets).toBeGreaterThanOrEqual(6);
    expect(seeded.alerts).toBe(5);
    expect(seeded.simulations).toBe(4);
    const get = await as(userId);
    const positions = (await get("/v1/investments/positions")).body.data as {
      valueCents: number | null;
    }[];
    expect(positions.every((position) => position.valueCents !== null)).toBe(true);
    expect((await get("/v1/investments/evolution?period=12m")).body.points.length).toBeGreaterThan(
      10,
    );
    expect((await get("/v1/subscriptions")).body.data.length).toBeGreaterThan(0);
    expect((await get("/v1/anomalies")).body.data.length).toBeGreaterThan(0);
    expect((await get("/v1/me/plan")).body.plan.id).toBe("pro");
    const goals = (await get("/v1/goals")).body.data as { progressSource: string }[];
    expect(goals.some((goal) => goal.progressSource === "positions")).toBe(true);
    const alerts = (await get("/v1/price-alerts")).body.data as { status: string }[];
    expect(alerts.filter((alert) => alert.status === "triggered")).toHaveLength(1);
    const conversations = (await get("/v1/chat/conversations")).body.data as unknown[];
    expect(conversations.length).toBeGreaterThanOrEqual(4);
  });

  it("de novo sem --fresh recusa; com --fresh troca tudo pelos mesmos números", async () => {
    const userId = await users.create();
    await runSeeders(seedApp, { userId, seed: 7 });
    const first = await counts(userId);
    const noticesOf = async () =>
      (await (await as(userId))("/v1/notifications?limit=50")).body.data as { type: string }[];
    const notices = await noticesOf();
    expect(notices.some((notice) => notice.type.startsWith("budget"))).toBe(true);
    await expect(runSeeders(seedApp, { userId, seed: 7 })).rejects.toThrow("--fresh");
    await runSeeders(seedApp, { userId, seed: 7, fresh: true });
    expect(await counts(userId)).toEqual(first);
    // Os avisos dos lançamentos e tetos apagados saem junto.
    expect(await noticesOf()).toHaveLength(notices.length);
  });

  it("personas: o plano e os perfis moldam os dados (Básico vê 3 meses, sem metas criadas)", async () => {
    const lucas = findPersona("lucas")!;
    const userId = await users.create({ plan: null });
    // Sem CPF: ele é único por conta e o banco de teste pode já ter as personas de `db:seed:personas`.
    await runSeeders(seedApp, { userId, seed: lucas.seed, persona: lucas });
    const get = await as(userId);
    expect((await get("/v1/me")).body).toMatchObject({
      displayName: "Lucas Pereira",
      phone: lucas.phone,
      cpfMasked: null,
    });
    expect((await get("/v1/me/plan")).body).toMatchObject({
      plan: { id: "basic" },
      usage: { aiQuestions: { used: 20 }, simulationRuns: { used: 1 } },
    });
    expect((await get("/v1/accounts")).body.data).toHaveLength(2);
    expect((await get("/v1/budgets")).body.data).toHaveLength(2);
    expect((await get("/v1/price-alerts")).body.data).toHaveLength(0);
    expect((await get("/v1/insights/spending/monthly?months=12")).body.months).toHaveLength(3);
    const onboarding = (await get("/v1/onboarding")).body as { finished: boolean };
    expect(onboarding.finished).toBe(true);
    // O Básico tem até 2 metas; o Lucas ainda não criou nenhuma.
    expect((await get("/v1/goals")).body.data).toHaveLength(0);
  });

  it("personas: quem acabou de chegar não tem banco, carteira, perfil nem onboarding", async () => {
    const tiago = findPersona("tiago")!;
    const userId = await users.create({ plan: null });
    await runSeeders(seedApp, { userId, seed: tiago.seed, persona: tiago });
    const get = await as(userId);
    expect((await get("/v1/accounts")).body.data).toHaveLength(0);
    expect((await get("/v1/investments/positions")).body.data).toHaveLength(0);
    expect((await get("/v1/chat/conversations")).body.data).toHaveLength(0);
    expect((await get("/v1/onboarding")).body.finished).toBe(false);
    expect((await get("/v1/me/plan")).body.plan.id).toBe("basic");
  });

  it("personas: dois anos de histórico no Pro, com a mesma semente dando o mesmo conjunto", async () => {
    const marina = findPersona("marina")!;
    const first = await users.create({ plan: null });
    await runSeeders(seedApp, { userId: first, seed: marina.seed, persona: marina });
    const second = await users.create({ plan: null });
    await runSeeders(seedApp, { userId: second, seed: marina.seed, persona: marina });
    const a = await as(first);
    const monthly = (await a("/v1/insights/spending/monthly?months=24")).body.months as unknown[];
    expect(monthly.length).toBe(24);
    expect(await counts(first)).toEqual(await counts(second));
    const total = async (userId: string) =>
      (
        await users.sql<{ n: number }[]>`
        select count(*)::int as n from public.transactions where user_id = ${userId}
      `
      )[0]!.n;
    expect(await total(first)).toBe(await total(second));
    expect(await total(first)).toBeGreaterThan(1_000);
  });

  it("contas por SQL: criar, achar e apagar (a cascata leva o perfil junto)", async () => {
    const db = seedApp.get(ServiceDatabase).db;
    const email = `seed-sql-${Date.now()}@guara.test`;
    const id = await createAuthUser(db, { email, password: "guara-dev-123", name: "Conta SQL" });
    expect(await findAuthUserId(db, email)).toBe(id);
    await users.sql`insert into public.profiles (user_id, display_name) values (${id}, 'Conta SQL')`;
    expect(await deleteAuthUser(db, email)).toBe(true);
    expect(await findAuthUserId(db, email)).toBeNull();
    const [row] = await users.sql`select 1 from public.profiles where user_id = ${id}`;
    expect(row).toBeUndefined();
    expect(await deleteAuthUser(db, email)).toBe(false);
  });

  it("--class: só o seeder pedido", async () => {
    const userId = await users.create();
    await runSeeders(seedApp, { userId, seeders: [BankingSeeder], seed: 3 });
    expect(await counts(userId)).toMatchObject({ accounts: 5, positions: 0, goals: 0 });
  });
});
