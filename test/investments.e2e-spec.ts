import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import Redis from "ioredis";
import type { App } from "supertest/types";
import { HTTP_FETCH } from "@/integrations";
import { PortfolioSnapshotService } from "@/modules/investments/portfolio-snapshot.service";
import { QuotedSymbolsRegistry } from "@/modules/market/quoted-symbols.registry";
import { INVESTOR_QUESTIONNAIRE as Q } from "@/shared/investor-profile";
import { WorkerModule } from "@/worker.module";
import { useCatalog } from "./utils/catalog";
import { fixtureFetch } from "./utils/fixture-fetch";
import { type TestAuth, createTestApp, createUserFactory, apiAs } from "./utils/test-app";

/** Terça, 11h em São Paulo: pregão aberto. */
const NOW = new Date("2026-10-20T14:00:00Z");

const CATALOG = [
  { symbol: "PETR4", name: "PETROBRAS PN", assetType: "stock" },
  { symbol: "KNRI11", name: "KINEA RENDA IMOBILIARIA", assetType: "fii" },
  { symbol: "^BVSP", name: "IBOVESPA", assetType: "index" },
];

function freezeClock(now: Date) {
  jest.useFakeTimers({
    now,
    advanceTimers: true,
    doNotFake: [
      "hrtime",
      "nextTick",
      "performance",
      "queueMicrotask",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "requestIdleCallback",
      "cancelIdleCallback",
      "setImmediate",
      "clearImmediate",
      "setInterval",
      "clearInterval",
      "setTimeout",
      "clearTimeout",
    ],
  });
}

async function clearMarketCache() {
  const redis = new Redis(process.env.REDIS_URL!);
  try {
    const keys = await redis.keys("guara:market:*");
    if (keys.length > 0) await redis.del(...keys);
  } finally {
    await redis.quit();
  }
}

interface PositionBody {
  id: string;
  symbol: string | null;
  quantity: string;
  averagePriceCents: number;
  valueCents: number | null;
  assetClass: string;
}

describe("investimentos e bens (e2e)", () => {
  const users = createUserFactory();
  const fake = fixtureFetch();
  let catalog: Awaited<ReturnType<typeof useCatalog>> | undefined;
  let app: INestApplication<App>;
  let auth: TestAuth;
  let worker: INestApplicationContext;

  // CDI, Selic e IPCA vêm do `/v2/macro` da Brapi, que só existe a partir do plano Startup.
  const originalPlan = process.env.BRAPI_PLAN;

  beforeAll(async () => {
    process.env.BRAPI_PLAN = "startup";
    freezeClock(NOW);
    catalog = await useCatalog(users.sql, CATALOG);
    await clearMarketCache();
    ({ app, auth } = await createTestApp([[HTTP_FETCH, fake.fetchFn]]));
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(HTTP_FETCH)
      .useValue(fake.fetchFn)
      .compile();
    worker = await moduleRef.createNestApplication({ logger: ["error"] }).init();
  });

  afterAll(async () => {
    if (originalPlan === undefined) delete process.env.BRAPI_PLAN;
    else process.env.BRAPI_PLAN = originalPlan;
    jest.useRealTimers();
    await app?.close();
    await worker?.close();
    await catalog?.restore();
    await clearMarketCache();
    await users.cleanup();
  });

  const as = (userId: string) => apiAs(app, auth, userId);
  type Api = Awaited<ReturnType<typeof as>>;

  const petr4 = {
    instrumentType: "stock",
    symbol: "petr4",
    quantity: "100",
    averagePriceCents: 3000,
  };
  const cdb = {
    instrumentType: "cdb",
    name: "CDB Banco X 110% CDI",
    quantity: "1",
    averagePriceCents: 1_000_000,
    manualValueCents: 1_100_000,
    manualValueDate: "2026-10-01",
  };

  async function expectValidation(api: Api, body: object, path: string) {
    const response = await api.post("/v1/investments/positions", body).expect(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.details.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ path })]),
    );
    return response.body.error.message as string;
  }

  it("cadastro: regras por instrumento e padrões", async () => {
    const api = await as(await users.create());

    await expectValidation(api, { ...petr4, symbol: undefined }, "symbol");
    expect(await expectValidation(api, { ...petr4, symbol: "XPTO3" }, "symbol")).toBe(
      "Não encontramos esse ativo.",
    );
    await expectValidation(api, { ...petr4, symbol: "^BVSP", instrumentType: "etf" }, "symbol");
    expect(await expectValidation(api, { ...petr4, instrumentType: "fii" }, "instrumentType")).toBe(
      "PETR4 é ação no catálogo.",
    );
    await expectValidation(
      api,
      { ...cdb, manualValueCents: undefined, manualValueDate: undefined },
      "manualValueCents",
    );
    await expectValidation(api, { ...cdb, manualValueDate: "2026-10-21" }, "manualValueDate");
    await expectValidation(
      api,
      {
        instrumentType: "other",
        name: "Coleção",
        quantity: "1",
        averagePriceCents: 1,
        manualValueCents: 1,
      },
      "assetClass",
    );

    const stock = await api.post("/v1/investments/positions", petr4).expect(201);
    expect(stock.body).toMatchObject({
      symbol: "PETR4",
      name: "PETROBRAS PN",
      assetClass: "equities",
      risk: "high",
      country: "BR",
      quantity: "100",
      costCents: 300_000,
      priceCents: 5800,
      valueCents: 580_000,
      valuationSource: "quote",
      valuedOn: "2026-10-20",
      gainCents: 280_000,
      returnPct: "93.33",
      portfolioPct: "100.00",
      source: "manual",
      externalId: null,
    });

    const fixed = await api.post("/v1/investments/positions", cdb).expect(201);
    expect(fixed.body).toMatchObject({
      assetClass: "fixed_income",
      risk: "low",
      symbol: null,
      priceCents: null,
      valueCents: 1_100_000,
      valuationSource: "manual",
      valuedOn: "2026-10-01",
      manualValueStale: false,
    });
  });

  it("isolamento: outra conta não vê nem altera a posição", async () => {
    const owner = await as(await users.create());
    const other = await as(await users.create());
    const { body } = await owner.post("/v1/investments/positions", cdb).expect(201);
    await other.get(`/v1/investments/positions/${body.id}`).expect(404);
    await other.patch(`/v1/investments/positions/${body.id}`, { name: "x" }).expect(404);
    await other.delete(`/v1/investments/positions/${body.id}`).expect(404);
    await other
      .post(`/v1/investments/positions/${body.id}/movements`, {
        kind: "contribution",
        amountCents: 1,
        occurredOn: "2026-10-10",
      })
      .expect(404);
  });

  it("duplicidade: manual igual ao do Open Finance, excluir ou manter separado", async () => {
    const userId = await users.create();
    const api = await as(userId);
    const other = await as(await users.create());
    const manual = await api.post("/v1/investments/positions", cdb).expect(201);
    // Posição do Open Finance como o sync grava (nome em outra caixa e com pontuação).
    const [openFinance] = await users.sql<{ id: string }[]>`
      insert into investment_positions
        (user_id, asset_class, instrument_type, name, risk, quantity, average_price_cents,
         market_value_cents, market_value_on, source, external_id)
      values (${userId}, 'fixed_income', 'cdb', 'CDB BANCO X - 110% CDI', 'low', 1, 1000000,
              1105000, '2026-10-19', 'malvo', 'ext-cdb-1')
      returning id
    `;
    const found = await api.get("/v1/investments/duplicates").expect(200);
    expect(found.body.data).toHaveLength(1);
    expect(found.body.data[0]).toMatchObject({
      manual: { id: manual.body.id, source: "manual" },
      openFinance: { id: openFinance!.id, source: "malvo", valueCents: 1_105_000 },
    });
    // Os dados de renda fixa da instituição chegam na posição (emissor, taxa, vencimento).
    await users.sql`
      update investment_positions
      set issuer = 'Banco X S.A.', rate_pct = 110, rate_index = 'cdi', matures_on = '2028-05-02'
      where id = ${openFinance!.id}
    `;
    expect(
      (await api.get(`/v1/investments/positions/${openFinance!.id}`).expect(200)).body,
    ).toMatchObject({
      issuer: "Banco X S.A.",
      ratePct: "110",
      rateIndex: "cdi",
      maturesOn: "2028-05-02",
      fixedAnnualRatePct: null,
    });

    // Outra conta não vê o par nem mexe na posição.
    expect((await other.get("/v1/investments/duplicates").expect(200)).body.data).toEqual([]);
    await other.post(`/v1/investments/positions/${manual.body.id}/keep-separate`, {}).expect(404);

    // Só o manual pode ser mantido separado; depois disso o par some.
    await api.post(`/v1/investments/positions/${openFinance!.id}/keep-separate`, {}).expect(409);
    await api.post(`/v1/investments/positions/${manual.body.id}/keep-separate`, {}).expect(204);
    expect((await api.get("/v1/investments/duplicates").expect(200)).body.data).toEqual([]);

    // O que vem da instituição não muda à mão: a próxima sincronização desfaria.
    const fromBank = `/v1/investments/positions/${openFinance!.id}`;
    await api.patch(fromBank, { quantity: "2" }).expect(409);
    await api.delete(fromBank).expect(409);
    await api
      .post(`${fromBank}/movements`, {
        kind: "contribution",
        amountCents: 100,
        occurredOn: "2026-10-15",
      })
      .expect(409);
    await other.delete(fromBank).expect(404);

    // Um manual novo igual volta a avisar; excluir o manual resolve.
    const again = await api.post("/v1/investments/positions", cdb).expect(201);
    expect((await api.get("/v1/investments/duplicates")).body.data).toHaveLength(1);
    await api.delete(`/v1/investments/positions/${again.body.id}`).expect(204);
    expect((await api.get("/v1/investments/duplicates")).body.data).toEqual([]);
  });

  it("movimentação: aporte e resgate gravam evento; PATCH corrige sem evento", async () => {
    const api = await as(await users.create());
    const stock = (await api.post("/v1/investments/positions", petr4).expect(201))
      .body as PositionBody;
    const fixed = (await api.post("/v1/investments/positions", cdb).expect(201))
      .body as PositionBody;
    const movements = (id: string) => `/v1/investments/positions/${id}/movements`;

    await api
      .post(movements(stock.id), {
        kind: "contribution",
        amountCents: 400_000,
        occurredOn: "2026-10-15",
      })
      .expect(422);
    await api
      .post(movements(stock.id), {
        kind: "contribution",
        amountCents: 400_000,
        quantity: "100",
        occurredOn: "2026-10-21",
      })
      .expect(422);
    const bought = await api
      .post(movements(stock.id), {
        kind: "contribution",
        amountCents: 400_000,
        quantity: "100",
        occurredOn: "2026-10-15",
      })
      .expect(201);
    expect(bought.body.movement).toMatchObject({
      kind: "contribution",
      amountCents: 400_000,
      quantity: "100",
    });
    expect(bought.body.position).toMatchObject({ quantity: "200", averagePriceCents: 3500 });

    const tooMuch = await api
      .post(movements(stock.id), {
        kind: "redemption",
        amountCents: 100,
        quantity: "200.5",
        occurredOn: "2026-10-16",
      })
      .expect(422);
    expect(tooMuch.body.error.message).toBe("A quantidade resgatada é maior que a da posição.");

    const redeemed = await api
      .post(movements(fixed.id), {
        kind: "redemption",
        amountCents: 100_000,
        occurredOn: "2026-10-16",
      })
      .expect(201);
    // 100.000 de 1.100.000: o custo cai na mesma fração (1.000.000 × 10/11).
    expect(redeemed.body.position).toMatchObject({
      averagePriceCents: 909_091,
      manualValueCents: 1_000_000,
      manualValueDate: "2026-10-16",
    });

    const corrected = await api
      .patch(`/v1/investments/positions/${stock.id}`, { quantity: "150", country: null })
      .expect(200);
    expect(corrected.body).toMatchObject({
      quantity: "150",
      averagePriceCents: 3500,
      country: null,
    });
    await api
      .patch(`/v1/investments/positions/${stock.id}`, { originalAveragePrice: "10" })
      .expect(422);
    // Corrigir só o nome não mexe no teto nem nos números.
    const renamed = await api
      .patch(`/v1/investments/positions/${fixed.id}`, { name: "CDB renomeado" })
      .expect(200);
    expect(renamed.body).toMatchObject({ name: "CDB renomeado", manualValueCents: 1_000_000 });
    await api
      .patch(`/v1/investments/positions/${fixed.id}`, { manualValueCents: null })
      .expect(422);

    const summary = await api.get("/v1/investments/summary").expect(200);
    expect(summary.body).toMatchObject({
      year: 2026,
      contributionsYearCents: 400_000,
      redemptionsYearCents: 100_000,
      dividendsYearCents: null,
    });

    const rows = await users.sql<{ count: string }[]>`
      select count(*) from public.investment_movements where position_id = ${stock.id}
    `;
    expect(Number(rows[0]!.count)).toBe(1);

    await api.delete(`/v1/investments/positions/${stock.id}`).expect(204);
    const left = await users.sql<{ count: string }[]>`
      select count(*) from public.investment_movements where position_id = ${stock.id}
    `;
    expect(Number(left[0]!.count)).toBe(0);
  });

  it("alocação × perfil com texto neutro e prévia que avisa o desalinhamento", async () => {
    const api = await as(await users.create());
    const empty = await api.get("/v1/investments/allocation").expect(200);
    expect(empty.body).toMatchObject({ profile: null, investedCents: 0 });
    expect(empty.body.items[0]).toMatchObject({ targetPct: null, status: null });

    await api.post("/v1/investments/positions", cdb).expect(201);
    const conservative = Object.fromEntries(Q.questions.map((q) => [q.id, q.options[0]!.id]));
    await api
      .post("/v1/investor-profile", { questionnaireVersion: Q.version, answers: conservative })
      .expect(201);

    const allocation = await api.get("/v1/investments/allocation").expect(200);
    expect(allocation.body.profile).toBe("conservative");
    for (const item of allocation.body.items as { message: string; targetPct: string }[]) {
      expect(item.targetPct).toMatch(/^\d+\.\d{2}$/);
      expect(item.message).toMatch(/alvo do seu perfil\.$/);
      expect(item.message).not.toMatch(/compr|vend|recomend/i);
    }

    const preview = await api
      .post("/v1/investments/positions/preview", { ...petr4, quantity: "1000" })
      .expect(200);
    expect(preview.body).toMatchObject({
      profile: "conservative",
      misaligned: true,
      position: { symbol: "PETR4", valueCents: 5_800_000, valuationSource: "quote" },
    });
    expect(preview.body.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          assetClass: "equities",
          message: expect.stringContaining("Com esta posição, Renda variável passa a"),
        }),
      ]),
    );
    expect(
      (preview.body.after as { assetClass: string }[]).find((i) => i.assetClass === "equities"),
    ).toMatchObject({ status: "above" });

    const list = await api.get("/v1/investments/positions").expect(200);
    expect(list.body.data).toHaveLength(1);
  });

  it("lista, agrupamento, exposição por país e resumo com bens", async () => {
    const api = await as(await users.create());
    await api.post("/v1/investments/positions", petr4).expect(201);
    await api.post("/v1/investments/positions", cdb).expect(201);
    await api
      .post("/v1/investments/positions", {
        instrumentType: "fii",
        symbol: "KNRI11",
        quantity: "10",
        averagePriceCents: 15_000,
      })
      .expect(201);
    await api
      .post("/v1/investments/positions", {
        instrumentType: "pension",
        name: "PGBL",
        country: "US",
        quantity: "1",
        averagePriceCents: 200_000,
        manualValueCents: 250_000,
        manualValueDate: "2026-08-01",
      })
      .expect(201);

    const byValue = await api.get("/v1/investments/positions").expect(200);
    expect(byValue.body.groups).toBeNull();
    // KNRI11 está no catálogo, mas a fonte falsa não tem cotação dele: sem valor, vai para o fim.
    expect((byValue.body.data as PositionBody[]).map((p) => p.valueCents)).toEqual([
      1_100_000,
      580_000,
      250_000,
      null,
    ]);
    const pension = byValue.body.data[2];
    expect(pension).toMatchObject({ manualValueStale: true, country: "US" });

    const ascReturn = await api
      .get("/v1/investments/positions?sortBy=return_pct&order=asc")
      .expect(200);
    expect((ascReturn.body.data as { returnPct: string | null }[]).map((p) => p.returnPct)).toEqual(
      ["10.00", "25.00", "93.33", null],
    );

    const grouped = await api.get("/v1/investments/positions?groupBy=class").expect(200);
    expect(
      (
        grouped.body.groups as { assetClass: string; valueCents: number; positions: unknown[] }[]
      ).map((g) => [g.assetClass, g.valueCents, g.positions.length]),
    ).toEqual([
      ["fixed_income", 1_350_000, 2],
      ["equities", 580_000, 1],
      ["real_estate", 0, 1],
    ]);

    const exposure = await api.get("/v1/investments/exposure").expect(200);
    expect(exposure.body).toEqual({
      investedCents: 1_930_000,
      items: [
        { group: "brazil", label: "Brasil", valueCents: 1_680_000, pct: "87.05" },
        { group: "abroad", label: "Exterior", valueCents: 250_000, pct: "12.95" },
        { group: "unknown", label: "Sem país definido", valueCents: 0, pct: "0.00" },
      ],
    });

    await api
      .post("/v1/belongings", {
        kind: "real_estate",
        name: "Apartamento",
        valueCents: 50_000_000,
        debtCents: 20_000_000,
      })
      .expect(201);
    const summary = await api.get("/v1/investments/summary").expect(200);
    expect(summary.body).toMatchObject({
      investedCents: 1_930_000,
      costCents: 1_650_000,
      gainCents: 430_000,
      returnPct: "28.67",
      unvaluedPositions: 1,
      belongings: { count: 1, valueCents: 50_000_000, debtCents: 20_000_000, netCents: 30_000_000 },
      totalNetWorthCents: 31_930_000,
    });
    // Bens não entram na alocação.
    const allocation = await api.get("/v1/investments/allocation").expect(200);
    expect(allocation.body.investedCents).toBe(1_930_000);
  });

  it("evolução por cotas comparada ao CDI, com o dia de hoje ao vivo", async () => {
    const userId = await users.create();
    const api = await as(userId);
    const position = (await api.post("/v1/investments/positions", cdb).expect(201))
      .body as PositionBody;
    await users.sql`
      insert into public.portfolio_snapshots
        (user_id, snapshot_date, invested_value_cents, cost_cents, unvalued_positions,
         belongings_net_cents, total_cents)
      values
        (${userId}, '2026-10-13', 1000000, 1000000, 0, 0, 1000000),
        (${userId}, '2026-10-16', 1050000, 1000000, 0, 0, 1050000),
        (${userId}, '2026-03-01', 900000, 900000, 0, 0, 900000)
    `;
    await api
      .post(`/v1/investments/positions/${position.id}/movements`, {
        kind: "contribution",
        amountCents: 50_000,
        occurredOn: "2026-10-19",
      })
      .expect(201);

    const evolution = await api.get("/v1/investments/evolution?period=6m").expect(200);
    expect(evolution.body).toMatchObject({ period: "6m", from: "2026-10-13", to: "2026-10-20" });
    expect(evolution.body.points).toEqual([
      { date: "2026-10-13", valueCents: 1_000_000, returnPct: "0.00", cdiPct: "0.00" },
      { date: "2026-10-16", valueCents: 1_050_000, returnPct: "5.00", cdiPct: "0.15" },
      // Hoje: 1.150.000 com 50.000 de aporte; 1.100.000 / 1.050.000 sobre a base anterior.
      { date: "2026-10-20", valueCents: 1_150_000, returnPct: "10.00", cdiPct: "0.20" },
    ]);
    expect(evolution.body.returnPct).toBe("10.00");

    const all = await api.get("/v1/investments/evolution?period=all").expect(200);
    expect(all.body.from).toBe("2026-03-01");
    await api.get("/v1/investments/evolution?period=2y").expect(422);

    // Variação do mês: contra a última foto do mês anterior; a de março é antiga demais.
    const withoutBaseline = await api.get("/v1/investments/summary").expect(200);
    expect(withoutBaseline.body.monthChangeCents).toBeNull();
    await users.sql`
      insert into public.portfolio_snapshots
        (user_id, snapshot_date, invested_value_cents, cost_cents, unvalued_positions,
         belongings_net_cents, total_cents)
      values (${userId}, '2026-09-30', 1000000, 1000000, 0, 0, 1000000)
    `;
    const withBaseline = await api.get("/v1/investments/summary").expect(200);
    expect(withBaseline.body.monthChangeCents).toBe(150_000);

    const fresh = await as(await users.create());
    expect((await fresh.get("/v1/investments/evolution").expect(200)).body).toEqual({
      period: "12m",
      from: null,
      to: null,
      returnPct: null,
      cdiPct: null,
      points: [],
    });
  });

  it("worker: foto diária idempotente e tickers da carteira no refresh-quotes", async () => {
    const userId = await users.create();
    const api = await as(userId);
    await api.post("/v1/investments/positions", petr4).expect(201);
    await api.post("/v1/investments/positions", cdb).expect(201);
    await api
      .post("/v1/belongings", { kind: "vehicle", name: "Carro", valueCents: 8_000_000 })
      .expect(201);

    const snapshots = worker.get(PortfolioSnapshotService);
    await expect(snapshots.snapshotUser(userId, "2026-10-20")).resolves.toBe(true);
    await expect(snapshots.snapshotUser(userId, "2026-10-20")).resolves.toBe(false);
    const [row] = await users.sql<Record<string, string | number>[]>`
      select invested_value_cents, cost_cents, unvalued_positions, belongings_net_cents, total_cents
      from public.portfolio_snapshots where user_id = ${userId}
    `;
    expect(row).toEqual({
      invested_value_cents: "1680000",
      cost_cents: "1300000",
      unvalued_positions: 0,
      belongings_net_cents: "8000000",
      total_cents: "9680000",
    });

    const run = await snapshots.snapshotAll();
    expect(run.failed).toBe(0);
    expect(run.users).toBeGreaterThanOrEqual(1);

    await expect(worker.get(QuotedSymbolsRegistry).collect()).resolves.toContain("PETR4");

    // O papel da API só lê a foto: não grava nem apaga.
    const denied = await users.sql
      .begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
        await tx`set local role guara_api`;
        await tx`delete from public.portfolio_snapshots where user_id = ${userId}`;
        return "deleted";
      })
      .catch((error: { code: string }) => error.code);
    expect(denied).toBe("42501");
  });

  it("bens: CRUD com valor informado e totais", async () => {
    const api = await as(await users.create());
    await api
      .post("/v1/belongings", {
        kind: "vehicle",
        name: "Moto",
        valueCents: 1_000_000,
        valueDate: "2026-10-21",
      })
      .expect(422);
    await api.post("/v1/belongings", { kind: "boat", name: "Barco", valueCents: 1 }).expect(422);

    const created = await api
      .post("/v1/belongings", { kind: "vehicle", name: "Moto", valueCents: 1_000_000 })
      .expect(201);
    expect(created.body).toMatchObject({
      kind: "vehicle",
      valueDate: "2026-10-20",
      debtCents: null,
      netCents: 1_000_000,
    });
    const updated = await api
      .patch(`/v1/belongings/${created.body.id}`, { valueCents: 900_000, debtCents: 300_000 })
      .expect(200);
    expect(updated.body).toMatchObject({ valueCents: 900_000, netCents: 600_000 });

    const list = await api.get("/v1/belongings").expect(200);
    expect(list.body.totals).toEqual({
      count: 1,
      valueCents: 900_000,
      debtCents: 300_000,
      netCents: 600_000,
    });
    await api.delete(`/v1/belongings/${created.body.id}`).expect(204);
    await api.get(`/v1/belongings/${created.body.id}`).expect(404);
  });

  it("segurança: movimento não aponta para posição de outra conta e o teto evita estouro", async () => {
    const victimId = await users.create();
    const attackerId = await users.create();
    const victim = await as(victimId);
    const { body: target } = await victim.post("/v1/investments/positions", cdb).expect(201);

    // Direto no banco pelo papel da API com as claims do atacante: a FK não passa pelo RLS,
    // então só a policy restritiva de pai impede o vínculo com a posição da vítima.
    const asAttacker = (position: string) =>
      users.sql
        .begin(async (tx) => {
          await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: attackerId, role: "authenticated" })}, true)`;
          await tx`set local role guara_api`;
          await tx`
            insert into public.investment_movements (user_id, position_id, kind, amount_cents, occurred_on)
            values (${attackerId}, ${position}, 'contribution', 1, '2026-10-20')
          `;
          return "inserted";
        })
        .catch((error: { code: string }) => error.code);
    await expect(asAttacker(target.id as string)).resolves.toBe("42501");

    const attacker = await as(attackerId);
    const { body: own } = await attacker.post("/v1/investments/positions", cdb).expect(201);
    await expect(asAttacker(own.id as string)).resolves.toBe("inserted");

    const huge = await victim
      .post("/v1/investments/positions", {
        ...petr4,
        quantity: "999999999999",
        averagePriceCents: 10_000_000,
      })
      .expect(422);
    expect(huge.body.error.message).toBe("O valor da posição passa do limite de R$ 100 bilhões.");
    await victim
      .post("/v1/investments/positions", { ...petr4, quantity: "1234567890123" })
      .expect(422);
    const overflow = await victim
      .post(`/v1/investments/positions/${target.id}/movements`, {
        kind: "contribution",
        amountCents: 10_000_000_000_000,
        occurredOn: "2026-10-20",
      })
      .expect(422);
    expect(overflow.body.error.details.issues[0].path).toBe("amountCents");
  });
});
