import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import Redis from "ioredis";
import request from "supertest";
import type { App } from "supertest/types";
import { HTTP_FETCH } from "@/integrations";
import { FipeRefreshService } from "@/modules/belongings/fipe-refresh.service";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import { WorkerModule } from "@/worker.module";
import { fixtureFetch } from "./utils/fixture-fetch";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

/** Veículo do fixture: VW Amarok 2014 diesel, R$ 92.345,00 na tabela de outubro de 2026. */
const AMAROK = { vehicleType: "cars", fipeCode: "005340-6", yearCode: "2014-3" };
const AMAROK_CENTS = 9_234_500;

async function redisDel(pattern: string) {
  const redis = new Redis(process.env.REDIS_URL!);
  try {
    const keys = await redis.keys(pattern);
    if (keys.length > 0) await redis.del(...keys);
  } finally {
    await redis.quit();
  }
}

/** Cache da FIPE inteiro (dado novo e cópia de segurança). */
const clearFipeCache = () => redisDel("guara:fipe:*");
/** Só o dado novo: a cópia de segurança fica, como depois de o TTL vencer. */
const expireFipeCache = async () => {
  const redis = new Redis(process.env.REDIS_URL!);
  try {
    const keys = (await redis.keys("guara:fipe:*")).filter((key) => !key.includes(":stale:"));
    if (keys.length > 0) await redis.del(...keys);
  } finally {
    await redis.quit();
  }
};

describe("bens com a tabela FIPE (e2e)", () => {
  const users = createUserFactory();
  const fake = fixtureFetch();
  const today = dayKeyInSaoPaulo(new Date());
  let app: INestApplication<App>;
  let auth: TestAuth;
  let worker: INestApplicationContext;

  beforeAll(async () => {
    await clearFipeCache();
    ({ app, auth } = await createTestApp([[HTTP_FETCH, fake.fetchFn]]));
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(HTTP_FETCH)
      .useValue(fake.fetchFn)
      .compile();
    worker = await moduleRef.createNestApplication({ logger: ["error"] }).init();
  });

  afterEach(() => fake.setDown(false));

  afterAll(async () => {
    await app?.close();
    await worker?.close();
    await clearFipeCache();
    await users.cleanup();
  });

  const as = async (userId: string) => {
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    const server = app.getHttpServer();
    return {
      get: (path: string) => request(server).get(path).set("Authorization", authorization),
      post: (path: string, body: object) =>
        request(server).post(path).set("Authorization", authorization).send(body),
      patch: (path: string, body: object) =>
        request(server).patch(path).set("Authorization", authorization).send(body),
    };
  };

  it("busca: marca, modelo, ano e preço, com cache e validação", async () => {
    const api = await as(await users.create());

    const brands = await api.get("/v1/belongings/fipe/brands?type=cars").expect(200);
    expect(brands.body).toEqual({
      data: expect.arrayContaining([{ code: "59", name: "VW - VolksWagen" }]),
      stale: false,
    });
    await api.get("/v1/belongings/fipe/brands?type=cars").expect(200);
    expect(fake.callsTo("/cars/brands")).toHaveLength(1);

    const models = await api.get("/v1/belongings/fipe/models?type=cars&brand=59").expect(200);
    expect(models.body.data).toContainEqual({
      code: "5940",
      name: "AMAROK High.CD 2.0 16V TDI 4x4 Dies. Aut",
    });
    const years = await api
      .get("/v1/belongings/fipe/years?type=cars&brand=59&model=5940")
      .expect(200);
    expect(years.body.data).toContainEqual({ code: "2014-3", name: "2014 Diesel" });

    const price = await api
      .get("/v1/belongings/fipe/price?type=cars&brand=59&model=5940&year=2014-3")
      .expect(200);
    expect(price.body).toEqual({
      vehicleType: "cars",
      fipeCode: "005340-6",
      yearCode: "2014-3",
      priceCents: AMAROK_CENTS,
      referenceMonth: "2026-10",
      brand: "VW - VolksWagen",
      model: "AMAROK High.CD 2.0 16V TDI 4x4 Dies. Aut",
      modelYear: 2014,
      fuel: "Diesel",
      stale: false,
    });

    await api.get("/v1/belongings/fipe/brands?type=boats").expect(422);
    await api.get("/v1/belongings/fipe/price?type=cars&brand=59&model=5940&year=2014").expect(422);
    await api
      .get("/v1/belongings/fipe/price?type=cars&brand=59&model=1234&year=2014-3")
      .expect(404);
  });

  it("cadastro do veículo pela FIPE e troca entre FIPE e valor informado", async () => {
    const api = await as(await users.create());

    const created = await api
      .post("/v1/belongings", { kind: "vehicle", name: "Amarok", fipe: AMAROK, debtCents: 1_000 })
      .expect(201);
    expect(created.body).toMatchObject({
      valueSource: "fipe",
      valueCents: AMAROK_CENTS,
      valueDate: today,
      debtCents: 1_000,
      netCents: AMAROK_CENTS - 1_000,
      fipe: { ...AMAROK, referenceMonth: "2026-10" },
    });
    const id = created.body.id as string;

    // Imóvel não usa FIPE; valor e FIPE juntos não; sem nenhum dos dois também não.
    await api
      .post("/v1/belongings", { kind: "real_estate", name: "Casa", fipe: AMAROK })
      .expect(422);
    await api
      .post("/v1/belongings", { kind: "vehicle", name: "x", fipe: AMAROK, valueCents: 1 })
      .expect(422);
    await api.post("/v1/belongings", { kind: "vehicle", name: "x" }).expect(422);
    // Código que a FIPE não tem: 404, nada gravado.
    await api
      .post("/v1/belongings", {
        kind: "vehicle",
        name: "x",
        fipe: { ...AMAROK, fipeCode: "000000-0" },
      })
      .expect(404);

    // A data de um valor da FIPE vem da tabela.
    await api.patch(`/v1/belongings/${id}`, { valueDate: "2026-01-01" }).expect(422);

    const manual = await api.patch(`/v1/belongings/${id}`, { valueCents: 8_000_000 }).expect(200);
    expect(manual.body).toMatchObject({ valueSource: "manual", valueCents: 8_000_000, fipe: null });

    const back = await api.patch(`/v1/belongings/${id}`, { fipe: AMAROK }).expect(200);
    expect(back.body).toMatchObject({ valueSource: "fipe", valueCents: AMAROK_CENTS });

    const off = await api.patch(`/v1/belongings/${id}`, { fipe: null }).expect(200);
    expect(off.body).toMatchObject({
      valueSource: "manual",
      valueCents: AMAROK_CENTS,
      fipe: null,
    });

    const list = await api.get("/v1/belongings").expect(200);
    expect(list.body.totals).toMatchObject({ count: 1, valueCents: AMAROK_CENTS });

    // Outra conta não enxerga o bem.
    const other = await as(await users.create());
    await other.get(`/v1/belongings/${id}`).expect(404);
  });

  it("FIPE fora do ar: busca usa a cópia guardada; sem cópia, 503 e nada gravado", async () => {
    const api = await as(await users.create());
    await api.get("/v1/belongings/fipe/brands?type=cars").expect(200);
    await expireFipeCache();
    fake.setDown(true);

    const stale = await api.get("/v1/belongings/fipe/brands?type=cars").expect(200);
    expect(stale.body.stale).toBe(true);

    const failed = await api.get("/v1/belongings/fipe/brands?type=motorcycles").expect(503);
    expect(failed.body.error.code).toBe("UPSTREAM_UNAVAILABLE");

    await clearFipeCache();
    await api.post("/v1/belongings", { kind: "vehicle", name: "Amarok", fipe: AMAROK }).expect(503);
    const list = await api.get("/v1/belongings").expect(200);
    expect(list.body.data).toEqual([]);
  });

  it("worker: atualiza o valor com a tabela do mês e não apaga nada com a FIPE fora", async () => {
    const userId = await users.create();
    const api = await as(userId);
    const created = await api
      .post("/v1/belongings", { kind: "vehicle", name: "Amarok", fipe: AMAROK })
      .expect(201);
    const id = created.body.id as string;
    const manual = await api
      .post("/v1/belongings", { kind: "vehicle", name: "Moto", valueCents: 1_000_000 })
      .expect(201);

    // O valor ficou com a tabela de setembro.
    await users.sql`
      update public.belongings
      set value_cents = 9000000, value_date = '2026-09-03', fipe_reference = '2026-09'
      where id = ${id}
    `;

    // FIPE fora do ar e sem nada no cache: a rodada para e o valor antigo fica.
    await clearFipeCache();
    fake.setDown(true);
    const refresh = worker.get(FipeRefreshService);
    const down = await refresh.refreshAll();
    expect(down.updated).toBe(0);
    expect(down.skipped).toBeGreaterThanOrEqual(1);
    let [row] = await users.sql<{ value_cents: string; fipe_reference: string }[]>`
      select value_cents, fipe_reference from public.belongings where id = ${id}
    `;
    expect(row).toEqual({ value_cents: "9000000", fipe_reference: "2026-09" });

    fake.setDown(false);
    const run = await refresh.refreshAll();
    expect(run.updated).toBeGreaterThanOrEqual(1);
    [row] = await users.sql<{ value_cents: string; fipe_reference: string }[]>`
      select value_cents, fipe_reference from public.belongings where id = ${id}
    `;
    expect(row).toEqual({ value_cents: String(AMAROK_CENTS), fipe_reference: "2026-10" });

    // O veículo com valor informado não muda.
    const untouched = await api.get(`/v1/belongings/${manual.body.id}`).expect(200);
    expect(untouched.body).toMatchObject({ valueSource: "manual", valueCents: 1_000_000 });

    // Rodar de novo no mesmo mês não regrava.
    await expect(refresh.refreshAll()).resolves.toMatchObject({ updated: 0 });
  });
});
