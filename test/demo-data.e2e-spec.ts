import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { HTTP_FETCH } from "@/integrations";
import { fixtureFetch } from "./utils/fixture-fetch";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

const DEMO_SYMBOLS = ["PETR4", "ITUB4", "VALE3", "BOVA11", "HGLG11", "MXRF11"];

describe("dados de exemplo (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let savedRates: Record<string, unknown>[] = [];
  let existingSymbols: string[] = [];
  const previous = process.env.ALLOW_DEMO_DATA;

  beforeAll(async () => {
    savedRates = await users.sql`select * from public.reference_rates`;
    existingSymbols = (
      await users.sql<{ symbol: string }[]>`
        select symbol from public.asset_catalog where symbol in ${users.sql(DEMO_SYMBOLS)}
      `
    ).map((row) => row.symbol);
  });

  afterAll(async () => {
    await app?.close();
    process.env.ALLOW_DEMO_DATA = previous;
    await users.sql`delete from public.reference_rates`;
    for (const row of savedRates) {
      await users.sql`insert into public.reference_rates ${users.sql(row)}`;
    }
    const created = DEMO_SYMBOLS.filter((symbol) => !existingSymbols.includes(symbol));
    if (created.length > 0) {
      await users.sql`delete from public.asset_catalog where symbol in ${users.sql(created)}`;
    }
    await users.cleanup();
  });

  async function start(enabled: boolean) {
    await app?.close();
    process.env.ALLOW_DEMO_DATA = enabled ? "true" : "false";
    ({ app, auth } = await createTestApp([[HTTP_FETCH, fixtureFetch().fetchFn]]));
  }

  async function as(userId: string) {
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    const server = app.getHttpServer();
    return {
      get: (path: string) => request(server).get(path).set("Authorization", authorization),
      post: (path: string) => request(server).post(path).set("Authorization", authorization),
      delete: (path: string) => request(server).delete(path).set("Authorization", authorization),
    };
  }

  it("sem ALLOW_DEMO_DATA (produção): indisponível e 403 para gravar ou apagar", async () => {
    await start(false);
    const api = await as(await users.create());
    expect((await api.get("/v1/me/demo-data").expect(200)).body).toEqual({
      available: false,
      seeded: false,
    });
    expect((await api.post("/v1/me/demo-data").expect(403)).body.error.code).toBe("FORBIDDEN");
    await api.delete("/v1/me/demo-data").expect(403);
  });

  it("grava, as telas leem pela API, gravar de novo não duplica e apagar limpa", async () => {
    await start(true);
    const userId = await users.create();
    const api = await as(userId);
    expect((await api.get("/v1/me/demo-data").expect(200)).body).toEqual({
      available: true,
      seeded: false,
    });

    expect((await api.post("/v1/me/demo-data").expect(201)).body).toEqual({
      available: true,
      seeded: true,
    });
    expect((await api.get("/v1/me/demo-data").expect(200)).body.seeded).toBe(true);

    const counts = async () => ({
      accounts: (await api.get("/v1/accounts").expect(200)).body.data.length,
      positions: (await api.get("/v1/investments/positions").expect(200)).body.data.length,
      belongings: (await api.get("/v1/belongings").expect(200)).body.data.length,
      goals: (await api.get("/v1/goals").expect(200)).body.data.length,
      budgets: (await api.get("/v1/budgets").expect(200)).body.data.length,
      alerts: (await api.get("/v1/price-alerts").expect(200)).body.data.length,
      simulations: (await api.get("/v1/simulations").expect(200)).body.data.length,
    });
    const first = await counts();
    expect(first).toEqual({
      accounts: 3,
      positions: 10,
      belongings: 2,
      goals: 3,
      budgets: 5,
      alerts: 3,
      simulations: 3,
    });

    const positions = (await api.get("/v1/investments/positions").expect(200)).body.data as {
      valueCents: number | null;
    }[];
    expect(positions.every((position) => position.valueCents !== null)).toBe(true);
    const evolution = (await api.get("/v1/investments/evolution?period=12m").expect(200)).body;
    expect(evolution.points.length).toBeGreaterThan(10);
    const transactions = (await api.get("/v1/transactions").expect(200)).body.data;
    expect(transactions.length).toBeGreaterThan(0);
    expect((await api.get("/v1/investor-profile").expect(200)).body).not.toBeNull();

    // Gravar de novo troca tudo (mesmos números, nada duplicado).
    await api.post("/v1/me/demo-data").expect(201);
    expect(await counts()).toEqual(first);

    expect((await api.delete("/v1/me/demo-data").expect(200)).body).toEqual({
      available: true,
      seeded: false,
    });
    expect(await counts()).toEqual({
      accounts: 0,
      positions: 0,
      belongings: 0,
      goals: 0,
      budgets: 0,
      alerts: 0,
      simulations: 0,
    });
  });
});
