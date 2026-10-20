import { jsonResponse } from "../../test/fixtures";
import { UpstreamError, getJson, isRetryableUpstreamError, postJson } from "./http";

describe("http", () => {
  it("postJson manda o corpo em JSON com os headers", async () => {
    let seen: RequestInit | undefined;
    const body = await postJson<{ id: string }>(
      (_url, init) => {
        seen = init;
        return Promise.resolve(jsonResponse({ id: "x" }));
      },
      "svc",
      "https://svc.test/send",
      { a: 1 },
      { headers: { Authorization: "Bearer k" } },
    );
    expect(body).toEqual({ id: "x" });
    expect(seen).toMatchObject({ method: "POST", body: '{"a":1}' });
    expect(seen!.headers).toMatchObject({
      Authorization: "Bearer k",
      "Content-Type": "application/json",
    });
  });

  it.each([
    [{ name: "rate_limit_exceeded", message: "x" }, 429, "rate_limited", "rate_limit_exceeded"],
    [
      { errors: [{ code: "PUSH_TOO_MANY_NOTIFICATIONS" }] },
      400,
      "bad_request",
      "PUSH_TOO_MANY_NOTIFICATIONS",
    ],
    ["não é json", 502, "unavailable", null],
  ])("erro %j (%i) vira kind=%s com code=%s", async (payload, status, kind, code) => {
    const error = await getJson(
      () =>
        Promise.resolve(
          typeof payload === "string"
            ? new Response(payload, { status })
            : jsonResponse(payload, status),
        ),
      "svc",
      "https://svc.test",
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error).toMatchObject({ kind, code, status });
  });

  it("só rede, 5xx e 429 valem retentativa", () => {
    expect(isRetryableUpstreamError(new UpstreamError("s", "unavailable", null, ""))).toBe(true);
    expect(isRetryableUpstreamError(new UpstreamError("s", "rate_limited", 429, ""))).toBe(true);
    expect(isRetryableUpstreamError(new UpstreamError("s", "bad_request", 422, ""))).toBe(false);
    expect(isRetryableUpstreamError(new Error("x"))).toBe(false);
  });
});
