import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { App } from "supertest/types";
import { HTTP_FETCH } from "@/integrations";
import { MarketJobsService } from "@/modules/market/market-jobs.service";
import { WorkerModule } from "@/worker.module";
import { fixtureFetch } from "./fixture-fetch";
import { clearMarketCache, freezeClock } from "./market";
import { type TestAuth, apiAs, createTestApp, createUserFactory } from "./test-app";

/** Quinta, 10h em São Paulo. Nas fixtures da Brapi: CDI 13,65% ao ano (19/10), Selic 13,75%, IPCA 4,58%. */
export const SIMULATIONS_NOW = new Date("2026-10-22T13:00:00Z");

export const cdbPosition = {
  instrumentType: "cdb",
  name: "CDB Banco X 110% CDI",
  quantity: "1",
  averagePriceCents: 1_000_000,
  manualValueCents: 1_100_000,
  manualValueDate: "2026-10-01",
};

/** No catálogo, mas a fonte falsa não tem cotação dele: posição sem valor. */
export const unquotedPosition = {
  instrumentType: "fii",
  symbol: "KNRI11",
  quantity: "10",
  averagePriceCents: 15_000,
};

export type TestApi = Awaited<ReturnType<typeof apiAs>>;

/** Os campos apontados por uma resposta 422. */
export const issuePaths = (body: unknown): string[] =>
  (body as { error: { details: { issues: { path: string }[] } } }).error.details.issues.map(
    (issue) => issue.path,
  );

export async function addPosition(api: TestApi, body: object): Promise<string> {
  return (await api.post("/v1/investments/positions", body).expect(201)).body.id as string;
}

/**
 * API e worker com o relógio parado e as taxas de referência vazias, para os testes do simulador
 * e das metas. As taxas e o catálogo são globais: `close()` devolve o que havia no banco local.
 */
export async function createSimulationsEnvironment() {
  const users = createUserFactory();
  const fake = fixtureFetch();
  // CDI, Selic e IPCA vêm do `/v2/macro` da Brapi, que só existe a partir do plano Startup.
  const originalPlan = process.env.BRAPI_PLAN;
  process.env.BRAPI_PLAN = "startup";
  freezeClock(SIMULATIONS_NOW);
  const savedRates = await users.sql<Record<string, unknown>[]>`
    select * from public.reference_rates
  `;
  await users.sql`delete from public.reference_rates`;
  const createdCatalog = await users.sql`
    insert into public.asset_catalog (symbol, name, asset_type, last_synced_at)
    values (${unquotedPosition.symbol}, 'KINEA RENDA IMOBILIARIA', 'fii', now())
    on conflict (symbol) do nothing
    returning symbol
  `;
  await clearMarketCache();
  const { app, auth }: { app: INestApplication<App>; auth: TestAuth } = await createTestApp([
    [HTTP_FETCH, fake.fetchFn],
  ]);
  const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] })
    .overrideProvider(HTTP_FETCH)
    .useValue(fake.fetchFn)
    .compile();
  const worker = await moduleRef.createNestApplication({ logger: ["error"] }).init();
  return {
    app,
    users,
    fake,
    jobs: worker.get(MarketJobsService),
    as: (userId: string) => apiAs(app, auth, userId),
    async close() {
      if (originalPlan === undefined) delete process.env.BRAPI_PLAN;
      else process.env.BRAPI_PLAN = originalPlan;
      jest.useRealTimers();
      await app.close();
      await worker.close();
      await users.sql`delete from public.reference_rates`;
      for (const row of savedRates)
        await users.sql`insert into public.reference_rates ${users.sql(row)}`;
      if (createdCatalog.length > 0)
        await users.sql`delete from public.asset_catalog where symbol = ${unquotedPosition.symbol}`;
      await clearMarketCache();
      await users.cleanup();
    },
  };
}

export type SimulationsEnvironment = Awaited<ReturnType<typeof createSimulationsEnvironment>>;
