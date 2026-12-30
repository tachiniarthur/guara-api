import { AppConfig, type Env } from "@/config";
import type { FetchFn } from "../http";
import { SupabaseAuthSignInClient } from "./auth-sign-in.client";

function setup(respond: () => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchFn: FetchFn = (url, init) => {
    calls.push({ url, init: init! });
    return Promise.resolve(respond());
  };
  const env = {
    SUPABASE_URL: "https://x.supabase.co/",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  } as unknown as Env;
  return { client: new SupabaseAuthSignInClient(new AppConfig(env), fetchFn), calls };
}

const reply = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe("SupabaseAuthSignInClient", () => {
  it("manda e-mail e senha e devolve a sessão", async () => {
    const { client, calls } = setup(() =>
      reply(200, { access_token: "access", refresh_token: "refresh", expires_in: 60 }),
    );
    await expect(client.signInWithPassword("ana@exemplo.com", "segredo")).resolves.toEqual({
      accessToken: "access",
      refreshToken: "refresh",
      expiresIn: 60,
    });
    expect(calls[0]!.url).toBe("https://x.supabase.co/auth/v1/token?grant_type=password");
    expect(calls[0]!.init.body).toBe('{"email":"ana@exemplo.com","password":"segredo"}');
    expect(calls[0]!.init.headers).toMatchObject({ apikey: "service-key" });
  });

  it.each([400, 401, 422])("%i de credencial devolve null", async (status) => {
    const { client } = setup(() => reply(status, { error_code: "invalid_credentials" }));
    await expect(client.signInWithPassword("a@b.com", "x")).resolves.toBeNull();
  });

  it.each([
    ["código no header", reply(401, {}, { "sb-error-code": "UNAUTHORIZED_INVALID_API_KEY" })],
    ["mensagem no corpo", reply(401, { message: "Invalid API key" })],
  ])("chave da API recusada (%s) é falha, não senha errada", async (_label, response) => {
    const { client } = setup(() => response);
    await expect(client.signInWithPassword("a@b.com", "x")).rejects.toMatchObject({
      kind: "auth",
      code: "invalid_api_key",
    });
  });

  it.each([
    [429, "rate_limited"],
    [503, "unavailable"],
  ])("%i vira UpstreamError", async (status, kind) => {
    const { client } = setup(() => reply(status));
    await expect(client.signInWithPassword("a@b.com", "x")).rejects.toMatchObject({ kind });
  });

  it("sem rede ou sem sessão na resposta: fora do ar", async () => {
    const offline = setup(() => Promise.reject(new TypeError("fetch failed")));
    await expect(offline.client.signInWithPassword("a@b.com", "x")).rejects.toMatchObject({
      kind: "unavailable",
    });
    const empty = setup(() => reply(200));
    await expect(empty.client.signInWithPassword("a@b.com", "x")).rejects.toMatchObject({
      kind: "unavailable",
    });
  });
});
