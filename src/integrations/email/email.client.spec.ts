import { AppConfig, type Env } from "@/config";
import { fixture, jsonResponse } from "../../../test/fixtures";
import type { FetchFn } from "../http";
import { HttpEmailClient } from "./email.client";

const env = (extra: Partial<Record<string, string>>) =>
  ({ RESEND_BASE_URL: "https://resend.test", ...extra }) as unknown as Env;

const message = {
  to: "ana@example.com",
  subject: "Assunto",
  html: "<p>oi</p>",
  text: "oi",
  idempotencyKey: "notification-1-email",
};

describe("HttpEmailClient", () => {
  it("envia com remetente, chave e Idempotency-Key", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fetchFn: FetchFn = (url, init) => {
      seen = { url, init: init! };
      return Promise.resolve(jsonResponse(fixture("resend/send-ok.json")));
    };
    const client = new HttpEmailClient(
      new AppConfig(env({ RESEND_API_KEY: "re_x", EMAIL_FROM: "Guará <avisos@guara.test>" })),
      fetchFn,
    );
    expect(client.configured).toBe(true);
    await expect(client.send(message)).resolves.toEqual({
      id: "49a3999c-0ce1-4ea6-ab68-afcd6dc2e794",
    });
    expect(seen!.url).toBe("https://resend.test/emails");
    expect(seen!.init.headers).toMatchObject({
      Authorization: "Bearer re_x",
      "Idempotency-Key": "notification-1-email",
    });
    expect(JSON.parse(seen!.init.body as string)).toEqual({
      from: "Guará <avisos@guara.test>",
      to: ["ana@example.com"],
      subject: "Assunto",
      html: "<p>oi</p>",
      text: "oi",
    });
  });

  it("429 vira kind=rate_limited com o nome do erro", async () => {
    const client = new HttpEmailClient(
      new AppConfig(env({ RESEND_API_KEY: "re_x", EMAIL_FROM: "a@guara.test" })),
      () => Promise.resolve(jsonResponse(fixture("resend/rate-limit.json"), 429)),
    );
    await expect(client.send(message)).rejects.toMatchObject({
      kind: "rate_limited",
      code: "rate_limit_exceeded",
    });
  });

  it("sem chave ou remetente não está configurado e não chama o Resend", async () => {
    const fetchFn = jest.fn<Promise<Response>, Parameters<FetchFn>>();
    const client = new HttpEmailClient(new AppConfig(env({ RESEND_API_KEY: "re_x" })), fetchFn);
    expect(client.configured).toBe(false);
    await expect(client.send(message)).rejects.toMatchObject({ kind: "auth" });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
