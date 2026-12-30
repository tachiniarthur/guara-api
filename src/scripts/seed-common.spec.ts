import { assertSeedAllowed } from "./seed-common";

const LOCAL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const POOLER = "postgresql://postgres.abcref:x@aws-0-sa-east-1.pooler.supabase.com:6543/postgres";
const DIRECT = "postgresql://postgres:x@db.abcref.supabase.co:5432/postgres";

describe("trava dos seeds", () => {
  const target = { nodeEnv: "development", databaseUrls: [LOCAL], allowRemote: undefined };

  it("banco local: libera sem confirmação", () => {
    expect(assertSeedAllowed(target)).toEqual({ isLocal: true });
  });

  it("produção: recusa mesmo com o banco local", () => {
    expect(() => assertSeedAllowed({ ...target, nodeEnv: "production" })).toThrow("production");
  });

  it.each([POOLER, DIRECT])("banco remoto (%s): exige a ref do projeto", (url) => {
    const remote = { ...target, databaseUrls: [url] };
    expect(() => assertSeedAllowed(remote)).toThrow("--allow-remote=<ref do projeto>");
    expect(() => assertSeedAllowed({ ...remote, allowRemote: "outra" })).toThrow("remoto");
    expect(assertSeedAllowed({ ...remote, allowRemote: "abcref" })).toEqual({ isLocal: false });
  });

  it("basta uma das conexões ser remota", () => {
    expect(() => assertSeedAllowed({ ...target, databaseUrls: [LOCAL, POOLER] })).toThrow("remoto");
  });
});
