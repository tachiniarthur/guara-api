import { AppConfig, type Env } from "@/config";
import { type FetchFn, isUpstreamError } from "../http";
import { SupabaseStorageClient } from "./storage.client";
import { InMemoryStorageClient } from "./testing";

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function setup(respond: (call: Call) => Response) {
  const calls: Call[] = [];
  const fetchFn: FetchFn = (url, init) => {
    const call = {
      url,
      method: init!.method!,
      headers: init!.headers as Record<string, string>,
      body: init!.body,
    };
    calls.push(call);
    return Promise.resolve(respond(call));
  };
  const env = {
    SUPABASE_URL: "http://supabase.test/",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  } as unknown as Env;
  return { client: new SupabaseStorageClient(new AppConfig(env), fetchFn), calls };
}

describe("SupabaseStorageClient", () => {
  it("upload com a service role, upsert e o caminho codificado", async () => {
    const { client, calls } = setup(() => new Response("{}", { status: 200 }));
    await client.upload("report-exports", "u1/relatório 1.csv", Buffer.from("a;b"), "text/csv");
    expect(calls[0]).toMatchObject({
      url: "http://supabase.test/storage/v1/object/report-exports/u1/relat%C3%B3rio%201.csv",
      method: "POST",
      headers: {
        Authorization: "Bearer service-key",
        apikey: "service-key",
        "Content-Type": "text/csv",
        "x-upsert": "true",
      },
    });
  });

  it("download devolve o conteúdo, ou null quando o objeto não existe", async () => {
    const { client, calls } = setup((call) =>
      call.url.endsWith("/missing.csv")
        ? new Response('{"statusCode":"404","error":"not_found"}', { status: 400 })
        : new Response("conteúdo", { status: 200 }),
    );
    expect((await client.download("b", "u1/a.csv"))?.toString()).toBe("conteúdo");
    expect(await client.download("b", "u1/missing.csv")).toBeNull();
    expect(calls[0]!.url).toBe("http://supabase.test/storage/v1/object/authenticated/b/u1/a.csv");
  });

  it("outro 400 é falha, não arquivo que não existe", async () => {
    const { client } = setup(
      () => new Response('{"statusCode":"403","error":"Unauthorized"}', { status: 400 }),
    );
    await expect(client.download("b", "u1/a.csv")).rejects.toMatchObject({ kind: "bad_request" });
  });

  it("remove manda os caminhos em prefixes; list pagina e pula subpastas", async () => {
    const page = (count: number, offset: number) =>
      Array.from({ length: count }, (_, i) => ({ name: `f${offset + i}.csv`, id: `id${i}` }));
    const { client, calls } = setup((call) => {
      if (call.method === "DELETE") return new Response("[]", { status: 200 });
      const { offset } = JSON.parse(call.body as string) as { offset: number };
      const items = offset === 0 ? [...page(999, 0), { name: "sub", id: null }] : page(2, 1_000);
      return new Response(JSON.stringify(items), { status: 200 });
    });
    await client.remove("b", ["u1/a.csv", "u1/b.pdf"]);
    expect(calls[0]).toMatchObject({
      url: "http://supabase.test/storage/v1/object/b",
      method: "DELETE",
    });
    expect(JSON.parse(calls[0]!.body as string)).toEqual({ prefixes: ["u1/a.csv", "u1/b.pdf"] });

    const paths = await client.list("b", "u1/");
    expect(paths).toHaveLength(1_001);
    expect(paths[0]).toBe("u1/f0.csv");
    expect(paths).not.toContain("u1/sub");
    expect(JSON.parse(calls[1]!.body as string)).toEqual({ prefix: "u1", limit: 1_000, offset: 0 });
  });

  it("listFolders devolve só as pastas da raiz", async () => {
    const { client, calls } = setup(
      () => new Response('[{"name":"u1","id":null},{"name":"solto.csv","id":"1"}]'),
    );
    expect(await client.listFolders("b")).toEqual(["u1"]);
    expect(JSON.parse(calls[0]!.body as string)).toMatchObject({ prefix: "" });
  });

  it("erro do Storage vira UpstreamError classificado", async () => {
    const { client } = setup(() => new Response("{}", { status: 503 }));
    const error: unknown = await client
      .upload("b", "p", Buffer.from(""), "text/csv")
      .catch((e: unknown) => e);
    expect(isUpstreamError(error, "unavailable")).toBe(true);
  });
});

describe("InMemoryStorageClient", () => {
  it("guarda, lista um nível e apaga", async () => {
    const storage = new InMemoryStorageClient();
    await storage.upload("b", "u1/a.csv", Buffer.from("a"), "text/csv");
    await storage.upload("b", "u1/sub/x.csv", Buffer.from("x"), "text/csv");
    await storage.upload("b", "u2/b.csv", Buffer.from("b"), "text/csv");
    expect(await storage.list("b", "u1")).toEqual(["u1/a.csv"]);
    expect(await storage.listFolders("b")).toEqual(["u1", "u2"]);
    await storage.remove("b", ["u1/a.csv", "nao/existe"]);
    expect(await storage.download("b", "u1/a.csv")).toBeNull();
    expect(storage.paths("b").sort()).toEqual(["u1/sub/x.csv", "u2/b.csv"]);
  });
});
