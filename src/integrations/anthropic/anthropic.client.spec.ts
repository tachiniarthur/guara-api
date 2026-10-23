import type { AppConfig } from "@/config";
import { fixture } from "../../../test/fixtures";
import type { FetchFn } from "../http";
import { type LlmEvent, SdkAnthropicClient, llmErrorKind } from "./anthropic.client";
import { FakeAnthropicClient, fakeApiError } from "./testing";

type StreamFixture = Record<"text" | "tool_use", Array<Record<string, unknown>>>;
const events = fixture<StreamFixture>("anthropic/message-stream.json");

const config = { get: (key: string) => (key === "ANTHROPIC_API_KEY" ? "sk-ant-test" : undefined) };

/** Resposta SSE como a API manda: `event: <tipo>` e `data: <json>`. */
function sse(list: Array<Record<string, unknown>>): Response {
  const body = list
    .map((event) => `event: ${event.type as string}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

function client(fetchFn: FetchFn) {
  return new SdkAnthropicClient(config as unknown as AppConfig, fetchFn);
}

const request = {
  model: "claude-haiku-5-5",
  max_tokens: 64,
  messages: [{ role: "user" as const, content: "Hello" }],
};

/** Tipo e chaves de cada evento (e do bloco ou delta dentro dele), para comparar formatos. */
function shape(event: Record<string, unknown>) {
  const inner = (event.content_block ?? event.delta ?? event.message) as
    Record<string, unknown> | undefined;
  return {
    type: event.type,
    keys: Object.keys(event).sort(),
    inner: inner && (inner.type as string),
  };
}

describe("SdkAnthropicClient (SDK real, fetch falso)", () => {
  it("monta a mensagem a partir do streaming da documentação, pelo fetch comum", async () => {
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    const stream = client((url, init) => {
      seen.push({ url, init });
      return Promise.resolve(sse(events.text));
    }).stream(request, { timeoutMs: 5_000 });
    const types: string[] = [];
    for await (const event of stream) types.push(event.type);
    const message = await stream.finalMessage();

    expect(types).toEqual(events.text.map((event) => event.type));
    expect(message.content).toEqual([expect.objectContaining({ type: "text", text: "Hello!" })]);
    expect(message.stop_reason).toBe("end_turn");
    expect(message.usage).toMatchObject({ input_tokens: 25, output_tokens: 15 });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe("https://api.anthropic.com/v1/messages");
    const body = JSON.parse(seen[0]!.init!.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({ model: "claude-haiku-5-5", max_tokens: 64, stream: true });
  });

  it("tool use: a entrada chega em pedaços e vira objeto no fim", async () => {
    const stream = client(() => Promise.resolve(sse(events.tool_use))).stream(request);
    const message = await stream.finalMessage();
    expect(message.stop_reason).toBe("tool_use");
    expect(message.content).toEqual([
      expect.objectContaining({
        type: "tool_use",
        name: "get_weather",
        input: { location: "San Francisco, CA" },
      }),
    ]);
  });

  it("erro da API vira um tipo que o chat entende", async () => {
    const stream = client(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            type: "error",
            error: { type: "rate_limit_error", message: "slow down" },
          }),
          {
            status: 429,
            headers: { "content-type": "application/json", "x-should-retry": "false" },
          },
        ),
      ),
    ).stream(request);
    const error = await stream.finalMessage().then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(llmErrorKind(error)).toBe("rate_limited");
  });
});

describe("FakeAnthropicClient", () => {
  async function collect(stream: AsyncIterable<LlmEvent>) {
    const list: LlmEvent[] = [];
    for await (const event of stream) list.push(event);
    return list;
  }

  it("gera eventos no mesmo formato da documentação", async () => {
    const fake = new FakeAnthropicClient().reply(
      { content: [{ type: "text", text: "Hello!" }] },
      {
        content: [
          { type: "tool_use", name: "get_weather", input: { location: "San Francisco, CA" } },
        ],
      },
    );
    const text = await collect(fake.stream(request));
    const tool = await collect(fake.stream(request));
    const shapes = (list: Array<Record<string, unknown>>) => [
      ...new Set(list.map((e) => JSON.stringify(shape(e)))),
    ];
    expect(shapes(text as unknown as Array<Record<string, unknown>>)).toEqual(
      expect.arrayContaining(shapes(events.text).filter((s) => !s.includes("content_block_start"))),
    );
    expect(text.map((event) => event.type)).toEqual([
      "message_start",
      "content_block_start",
      "content_block_delta",
      "content_block_stop",
      "message_delta",
      "message_stop",
    ]);
    expect(tool.map((event) => event.type)).toEqual(events.tool_use.map((event) => event.type));
    expect(shapes(tool as unknown as Array<Record<string, unknown>>)).toEqual(
      shapes(events.tool_use),
    );
    expect(fake.calls).toHaveLength(2);
  });

  it("cancelamento: para no meio, rejeita com APIUserAbortError e marca a chamada", async () => {
    const fake = new FakeAnthropicClient().reply({
      content: [{ type: "text", text: "um dois três quatro cinco seis" }],
      hangAfterDeltas: 1,
    });
    const controller = new AbortController();
    const stream = fake.stream(request, { signal: controller.signal });
    const received: string[] = [];
    const reading = (async () => {
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          received.push(event.delta.text);
          controller.abort();
        }
      }
    })();
    expect(llmErrorKind(await reading.catch((reason: unknown) => reason))).toBe("aborted");
    expect(llmErrorKind(await stream.finalMessage().catch((reason: unknown) => reason))).toBe(
      "aborted",
    );
    expect(received).toEqual(["um dois "]);
    expect(fake.calls[0]!.aborted).toBe(true);
  });

  it("erro roteirizado e chamada sem roteiro", async () => {
    const fake = new FakeAnthropicClient().reply({
      error: fakeApiError(529, "overloaded_error"),
      content: [],
    });
    const error = await fake
      .stream(request)
      .finalMessage()
      .catch((reason: unknown) => reason);
    expect(llmErrorKind(error)).toBe("overloaded");
    expect(() => fake.stream(request)).toThrow("sem resposta roteirizada");
  });
});
