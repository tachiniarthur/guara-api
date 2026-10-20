import { AppConfig, type Env } from "@/config";
import { fixture, jsonResponse } from "../../../test/fixtures";
import type { FetchFn } from "../http";
import { HttpPushClient } from "./push.client";

function setup(responses: (body: unknown) => Response, token?: string) {
  const calls: Array<{ url: string; body: unknown; headers: Record<string, string> }> = [];
  const fetchFn: FetchFn = (url, init) => {
    const body = JSON.parse(init!.body as string) as unknown;
    calls.push({ url, body, headers: init!.headers as Record<string, string> });
    return Promise.resolve(responses(body));
  };
  const env = {
    EXPO_PUSH_BASE_URL: "https://exp.test/--/api/v2/push",
    EXPO_ACCESS_TOKEN: token,
  } as unknown as Env;
  return { client: new HttpPushClient(new AppConfig(env), fetchFn), calls };
}

const message = (n: number) => ({ to: `ExponentPushToken[${n}]`, title: "t", body: "b" });

describe("HttpPushClient", () => {
  it("envia e devolve um ticket por mensagem, com o token de acesso", async () => {
    const { client, calls } = setup(
      () => jsonResponse(fixture("expo/send-ok-and-unregistered.json")),
      "expo-token",
    );
    const tickets = await client.send([message(1), message(2)]);
    expect(tickets[0]).toEqual({ status: "ok", id: "XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX" });
    expect(tickets[1]).toMatchObject({
      status: "error",
      details: { error: "DeviceNotRegistered" },
    });
    expect(calls[0]!.url).toBe("https://exp.test/--/api/v2/push/send");
    expect(calls[0]!.headers.Authorization).toBe("Bearer expo-token");
  });

  it("divide em lotes de 100 mensagens", async () => {
    const { client, calls } = setup((body) =>
      jsonResponse({ data: (body as unknown[]).map((_, i) => ({ status: "ok", id: `t${i}` })) }),
    );
    const tickets = await client.send(Array.from({ length: 250 }, (_, i) => message(i)));
    expect(tickets).toHaveLength(250);
    expect(calls.map((call) => (call.body as unknown[]).length)).toEqual([100, 100, 50]);
    expect(calls[0]!.headers.Authorization).toBeUndefined();
  });

  it("ticket faltando na resposta vira erro daquela mensagem", async () => {
    const { client } = setup(() => jsonResponse({ data: [{ status: "ok", id: "a" }] }));
    const tickets = await client.send([message(1), message(2)]);
    expect(tickets[1]).toMatchObject({ status: "error" });
  });

  it("erro da requisição inteira traz o código da Expo", async () => {
    const { client } = setup(() => jsonResponse(fixture("expo/too-many-notifications.json"), 400));
    await expect(client.send([message(1)])).rejects.toMatchObject({
      kind: "bad_request",
      code: "PUSH_TOO_MANY_NOTIFICATIONS",
    });
  });

  it("busca recibos em lotes de 1000 ids", async () => {
    const { client, calls } = setup(() => jsonResponse(fixture("expo/receipts.json")));
    const ids = Array.from({ length: 1500 }, (_, i) => `id${i}`);
    const receipts = await client.getReceipts(ids);
    expect(calls.map((call) => (call.body as { ids: string[] }).ids.length)).toEqual([1000, 500]);
    expect(calls[0]!.url).toBe("https://exp.test/--/api/v2/push/getReceipts");
    expect(receipts["ZZZZZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZZZZZZZZZ"]).toMatchObject({
      details: { error: "DeviceNotRegistered" },
    });
  });
});
