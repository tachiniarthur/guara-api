import { AppConfig, type Env } from "@/config";
import { type FetchFn, isUpstreamError } from "../http";
import { SupabaseAuthAdminClient } from "./auth-admin.client";

function setup(status: number) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchFn: FetchFn = (url, init) => {
    calls.push({ url, init: init! });
    return Promise.resolve(new Response("{}", { status }));
  };
  const env = {
    SUPABASE_URL: "http://supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  } as unknown as Env;
  return { client: new SupabaseAuthAdminClient(new AppConfig(env), fetchFn), calls };
}

describe("SupabaseAuthAdminClient.deleteUser", () => {
  it("DELETE no admin do Auth com a service role", async () => {
    const { client, calls } = setup(200);
    await client.deleteUser("u-1");
    expect(calls[0]!.url).toBe("http://supabase.test/auth/v1/admin/users/u-1");
    expect(calls[0]!.init).toMatchObject({
      method: "DELETE",
      headers: { Authorization: "Bearer service-key", apikey: "service-key" },
    });
  });

  it("usuário que já não existe não é erro", async () => {
    await expect(setup(404).client.deleteUser("u-1")).resolves.toBeUndefined();
  });

  it("falha do Auth vira UpstreamError", async () => {
    const error: unknown = await setup(500)
      .client.deleteUser("u-1")
      .catch((e: unknown) => e);
    expect(isUpstreamError(error, "unavailable")).toBe(true);
  });
});
