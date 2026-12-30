import { InvalidEnvError, parseEnv } from "./load-env";

const valid = {
  NODE_ENV: "development",
  CORS_ORIGINS: "http://localhost:3000, https://app.guara.com.br",
  DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
  REDIS_URL: "redis://127.0.0.1:6379",
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
};

describe("parseEnv", () => {
  it("aplica padrões e deriva valores", () => {
    const env = parseEnv(valid);
    expect(env.PORT).toBe(3333);
    expect(env.CORS_ORIGINS).toEqual(["http://localhost:3000", "https://app.guara.com.br"]);
    expect(env.SUPABASE_JWT_VERIFICATION).toBe("jwks");
    expect(env.SUPABASE_JWT_ISSUER).toBe("http://127.0.0.1:54321/auth/v1");
    expect(env.DATABASE_SERVICE_URL).toBe(valid.DATABASE_URL);
    expect(env.DATABASE_POOL_MODE).toBe("session");
    expect(env.BRAPI_PLAN).toBe("free");
    expect(env.BRAPI_BASE_URL).toBe("https://brapi.dev/api");
    expect(env.SCHEDULER_ENABLED).toBe(true);
    expect(env.TWELVE_DATA_API_KEY).toBeUndefined();
    expect(env.TWELVE_DATA_LICENSE).toBe("dev");
    expect(env.TWELVE_DATA_ALLOWED_USER_IDS).toEqual([]);
    expect(env.TWELVE_DATA_CREDITS_PER_MINUTE).toBe(8);
    expect(env.TWELVE_DATA_CREDITS_PER_DAY).toBe(800);
    expect(env.TWELVE_DATA_BUDGET_RATIO).toBe(0.8);
  });

  it("lê a allowlist da Twelve Data como uuids e rejeita licença desconhecida", () => {
    const id = "6f1c1d3e-8a1b-4c3d-9e2f-0a1b2c3d4e5f";
    expect(
      parseEnv({ ...valid, TWELVE_DATA_ALLOWED_USER_IDS: ` ${id} ,` }).TWELVE_DATA_ALLOWED_USER_IDS,
    ).toEqual([id]);
    expect(() => parseEnv({ ...valid, TWELVE_DATA_ALLOWED_USER_IDS: "eu" })).toThrow(
      /TWELVE_DATA_ALLOWED_USER_IDS/,
    );
    expect(() => parseEnv({ ...valid, TWELVE_DATA_LICENSE: "free" })).toThrow(
      /TWELVE_DATA_LICENSE/,
    );
  });

  it("lê SCHEDULER_ENABLED como booleano e rejeita plano da Brapi desconhecido", () => {
    expect(parseEnv({ ...valid, SCHEDULER_ENABLED: "false" }).SCHEDULER_ENABLED).toBe(false);
    expect(() => parseEnv({ ...valid, SCHEDULER_ENABLED: "0" })).toThrow(/SCHEDULER_ENABLED/);
    expect(() => parseEnv({ ...valid, BRAPI_PLAN: "enterprise" })).toThrow(/BRAPI_PLAN/);
  });

  describe("DATABASE_POOL_MODE", () => {
    const pooler =
      "postgresql://postgres.ref:senha@aws-0-sa-east-1.pooler.supabase.com:6543/postgres";

    it("aceita o modo transação para o pooler na 6543", () => {
      const env = parseEnv({ ...valid, DATABASE_URL: pooler, DATABASE_POOL_MODE: "transaction" });
      expect(env.DATABASE_POOL_MODE).toBe("transaction");
    });

    it("rejeita valor desconhecido", () => {
      expect(() => parseEnv({ ...valid, DATABASE_POOL_MODE: "statement" })).toThrow(
        /DATABASE_POOL_MODE/,
      );
    });

    it.each(["DATABASE_URL", "DATABASE_SERVICE_URL"])(
      "rejeita o modo sessão com %s na porta 6543",
      (key) => {
        expect(() => parseEnv({ ...valid, [key]: pooler })).toThrow(/DATABASE_POOL_MODE/);
      },
    );
  });

  it("falha listando todas as variáveis obrigatórias ausentes", () => {
    try {
      parseEnv({});
      fail("deveria lançar");
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidEnvError);
      const issues = (error as InvalidEnvError).issues.join("\n");
      for (const key of ["DATABASE_URL", "SUPABASE_URL", "REDIS_URL", "ENCRYPTION_KEY"]) {
        expect(issues).toContain(key);
      }
    }
  });

  it("rejeita ENCRYPTION_KEY com tamanho errado", () => {
    expect(() => parseEnv({ ...valid, ENCRYPTION_KEY: "curta" })).toThrow(/ENCRYPTION_KEY/);
  });

  it("exige o secret quando a verificação é por secret", () => {
    expect(() => parseEnv({ ...valid, SUPABASE_JWT_VERIFICATION: "secret" })).toThrow(
      /SUPABASE_JWT_SECRET/,
    );
  });

  it("exige as chaves externas em produção", () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: "production" })).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("ambiente de teste em produção: sobe sem as chaves externas e com o worker junto", () => {
    const env = parseEnv({
      ...valid,
      NODE_ENV: "production",
      REQUIRE_EXTERNAL_KEYS: "false",
      RUN_WORKER_IN_PROCESS: "true",
    });
    expect(env).toMatchObject({ REQUIRE_EXTERNAL_KEYS: false, RUN_WORKER_IN_PROCESS: true });
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("recusa liberar plano sem pagamento em produção", () => {
    const production = { ...valid, NODE_ENV: "production", ALLOW_PLAN_SELF_SERVICE: "true" };
    expect(() => parseEnv(production)).toThrow(/ALLOW_PLAN_SELF_SERVICE/);
    expect(
      parseEnv({ ...production, REQUIRE_EXTERNAL_KEYS: "false" }).ALLOW_PLAN_SELF_SERVICE,
    ).toBe(true);
  });

  it("trata string vazia como ausente", () => {
    expect(parseEnv({ ...valid, BRAPI_TOKEN: "" }).BRAPI_TOKEN).toBeUndefined();
  });
});
