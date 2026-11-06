import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types";
import { BankingSeeder } from "@/database/seeders/banking.seeder";
import { runSeeders } from "@/database/seeders/run-seeders";
import { SeedModule } from "@/database/seeders/seed.module";
import { HTTP_FETCH } from "@/integrations";
import { fixtureFetch } from "./utils/fixture-fetch";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

const SEEDED_SYMBOLS = ["PETR4", "ITUB4", "VALE3", "BOVA11", "HGLG11", "MXRF11"];

describe("seeders (pnpm db:seed) (e2e)", () => {
  const users = createUserFactory();
  let seedApp: INestApplicationContext;
  let app: INestApplication<App>;
  let auth: TestAuth;
  let savedRates: Record<string, unknown>[] = [];
  let existingSymbols: string[] = [];

  beforeAll(async () => {
    savedRates = await users.sql`select * from public.reference_rates`;
    existingSymbols = (
      await users.sql<{ symbol: string }[]>`
        select symbol from public.asset_catalog where symbol in ${users.sql(SEEDED_SYMBOLS)}
      `
    ).map((row) => row.symbol);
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
    const created = SEEDED_SYMBOLS.filter((symbol) => !existingSymbols.includes(symbol));
    if (created.length > 0) {
      await users.sql`delete from public.asset_catalog where symbol in ${users.sql(created)}`;
    }
    await users.cleanup();
  });

  async function as(userId: string) {
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    return (path: string) =>
      request(app.getHttpServer()).get(path).set("Authorization", authorization).expect(200);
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
    await runSeeders(seedApp, { userId });
    expect(await counts(userId)).toEqual({
      accounts: 3,
      positions: 10,
      belongings: 2,
      goals: 3,
      budgets: 5,
      alerts: 3,
      simulations: 3,
    });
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
  });

  it("de novo sem --fresh recusa; com --fresh troca tudo pelos mesmos números", async () => {
    const userId = await users.create();
    await runSeeders(seedApp, { userId });
    const first = await counts(userId);
    await expect(runSeeders(seedApp, { userId })).rejects.toThrow("--fresh");
    await runSeeders(seedApp, { userId, fresh: true });
    expect(await counts(userId)).toEqual(first);
  });

  it("--class: só o seeder pedido", async () => {
    const userId = await users.create();
    await runSeeders(seedApp, { userId, seeders: [BankingSeeder] });
    expect(await counts(userId)).toMatchObject({ accounts: 3, positions: 0, goals: 0 });
  });
});
