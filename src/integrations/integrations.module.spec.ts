import { Test } from "@nestjs/testing";
import { ConfigModule } from "@/config";
import {
  AnthropicClient,
  BcbSgsClient,
  BrapiClient,
  FipeClient,
  HTTP_FETCH,
  type FetchFn,
  IntegrationsModule,
  MalvoClient,
  NotImplementedError,
  PushClient,
} from "./index";

describe("IntegrationsModule", () => {
  const original = { ...process.env };

  beforeAll(() => {
    Object.assign(process.env, {
      NODE_ENV: "test",
      CORS_ORIGINS: "http://localhost:3000",
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
      SUPABASE_URL: "http://127.0.0.1:54321",
      SUPABASE_SERVICE_ROLE_KEY: "service-key",
      REDIS_URL: "redis://127.0.0.1:6380",
      ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
    });
  });
  afterAll(() => {
    process.env = original;
  });

  const compile = () =>
    Test.createTestingModule({ imports: [ConfigModule, IntegrationsModule] }).compile();

  it("em teste o fetch recusa qualquer chamada externa", async () => {
    const moduleRef = await compile();
    const fetchFn = moduleRef.get<FetchFn>(HTTP_FETCH);
    await expect(fetchFn("https://brapi.dev/api/v2/stocks/quote")).rejects.toThrow(
      /bloqueada em teste: brapi\.dev/,
    );
    // Os clients reais herdam a trava: viram erro de serviço indisponível.
    await expect(moduleRef.get(BrapiClient).getQuotes(["PETR4"])).rejects.toMatchObject({
      kind: "unavailable",
    });
    await expect(
      moduleRef.get(BcbSgsClient).getSeries(12, "2026-10-01", "2026-10-20"),
    ).rejects.toMatchObject({ kind: "unavailable" });
    await expect(
      moduleRef.get(PushClient).send([{ to: "ExponentPushToken[x]", title: "t", body: "b" }]),
    ).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("os clients ainda não implementados não fazem chamada real", async () => {
    const moduleRef = await compile();
    const calls: Array<() => unknown> = [
      () => moduleRef.get(MalvoClient).listAccounts("item"),
      () =>
        moduleRef.get(AnthropicClient).createMessage({ system: "", messages: [], maxTokens: 1 }),
      () => moduleRef.get(FipeClient).listBrands("cars"),
    ];
    for (const call of calls) {
      expect(call).toThrow(NotImplementedError);
    }
  });
});
