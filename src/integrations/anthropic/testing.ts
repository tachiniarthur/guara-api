/**
 * Client falso da Anthropic para os testes (fora do build). Responde com turnos roteirizados,
 * gerando os eventos de streaming no formato da documentação (`message_start`,
 * `content_block_start`/`_delta`/`_stop`, `message_delta`, `message_stop`; amostra em
 * `test/fixtures/anthropic/message-stream.json`), e registra cada requisição. Nenhum teste
 * chama a Anthropic de verdade.
 */
import Anthropic, { type APIError } from "@anthropic-ai/sdk";
import {
  AnthropicClient,
  type LlmEvent,
  type LlmRequest,
  type LlmResponse,
  type LlmStream,
  type LlmStreamOptions,
} from "./anthropic.client";

export type FakeBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; name: string; input: unknown; id?: string }
  /** Pensamento omitido (o padrão dos modelos novos): texto vazio e assinatura. */
  | { type: "thinking" };

export interface FakeTurn {
  content: FakeBlock[];
  /** Padrão: `tool_use` se houver bloco de tool, senão `end_turn`. */
  stopReason?: Anthropic.StopReason;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
  /** Depois de tantos deltas de texto, para e espera o cancelamento (resposta "infinita"). */
  hangAfterDeltas?: number;
  /** Atraso entre eventos, em ms. */
  delayMs?: number;
  /** Falha com este erro (depois do `message_start`, se `errorAfterStart`). */
  error?: Error;
  errorAfterStart?: boolean;
}

export interface FakeCall {
  request: LlmRequest;
  options: LlmStreamOptions;
  /** Se a chamada terminou cancelada. */
  aborted: boolean;
}

/** Erro da API como o SDK cria a partir da resposta (ex.: 429 `rate_limit_error`). */
export function fakeApiError(status: number, type: string, message = type): APIError {
  return Anthropic.APIError.generate(
    status,
    { type: "error", error: { type, message } },
    message,
    new Headers(),
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Texto em pedaços de duas palavras, como os `text_delta` chegam. */
function chunks(text: string): string[] {
  const words = text.split(/(?<=\s)/);
  const out: string[] = [];
  for (let index = 0; index < words.length; index += 2) {
    out.push(words.slice(index, index + 2).join(""));
  }
  return out.length > 0 ? out : [""];
}

class FakeStream implements LlmStream {
  private readonly events: LlmEvent[] = [];
  private readonly waiters: Array<() => void> = [];
  private finished = false;
  private failure: unknown = null;
  private readonly controller = new AbortController();
  private readonly result: Promise<LlmResponse>;

  constructor(
    private readonly turn: FakeTurn,
    private readonly model: string,
    signal: AbortSignal | undefined,
    private readonly call: FakeCall,
    private readonly id: string,
  ) {
    if (signal?.aborted) this.controller.abort();
    signal?.addEventListener("abort", () => this.abort(), { once: true });
    this.result = this.run();
    // Sem consumidor do finalMessage, a rejeição não pode virar unhandled.
    this.result.catch(() => undefined);
  }

  abort(): void {
    if (this.controller.signal.aborted) return;
    this.controller.abort();
    this.wake();
  }

  finalMessage(): Promise<LlmResponse> {
    return this.result;
  }

  async *[Symbol.asyncIterator](): AsyncIterator<LlmEvent> {
    let index = 0;
    while (true) {
      if (index < this.events.length) {
        yield this.events[index++]!;
        continue;
      }
      if (this.finished) {
        if (this.failure) throw this.failure as Error;
        return;
      }
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
  }

  private wake() {
    for (const resolve of this.waiters.splice(0)) resolve();
  }

  private async emit(event: LlmEvent) {
    if (this.turn.delayMs) await sleep(this.turn.delayMs);
    this.checkAborted();
    this.events.push(event);
    this.wake();
  }

  private checkAborted() {
    if (this.controller.signal.aborted) throw new Anthropic.APIUserAbortError();
  }

  private async run(): Promise<LlmResponse> {
    try {
      const message = await this.produce();
      this.finished = true;
      this.wake();
      return message;
    } catch (error) {
      this.call.aborted = error instanceof Anthropic.APIUserAbortError;
      this.failure = error;
      this.finished = true;
      this.wake();
      throw error;
    }
  }

  private async produce(): Promise<LlmResponse> {
    const { turn } = this;
    await Promise.resolve();
    this.checkAborted();
    if (turn.error && !turn.errorAfterStart) throw turn.error;
    const usage = {
      input_tokens: turn.usage?.input_tokens ?? 100,
      output_tokens: turn.usage?.output_tokens ?? 20,
      cache_creation_input_tokens: turn.usage?.cache_creation_input_tokens ?? 0,
      cache_read_input_tokens: turn.usage?.cache_read_input_tokens ?? 0,
    };
    const stopReason =
      turn.stopReason ??
      (turn.content.some((block) => block.type === "tool_use") ? "tool_use" : "end_turn");
    await this.emit({
      type: "message_start",
      message: {
        id: this.id,
        type: "message",
        role: "assistant",
        model: this.model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { ...usage, output_tokens: 1 },
      },
    } as unknown as LlmEvent);
    if (turn.error) throw turn.error;

    const content: unknown[] = [];
    let deltas = 0;
    for (const [index, block] of turn.content.entries()) {
      if (block.type === "text") {
        await this.emit({
          type: "content_block_start",
          index,
          content_block: { type: "text", text: "", citations: null },
        } as unknown as LlmEvent);
        for (const piece of chunks(block.text)) {
          if (turn.hangAfterDeltas !== undefined && deltas >= turn.hangAfterDeltas) {
            await this.hang();
          }
          await this.emit({
            type: "content_block_delta",
            index,
            delta: { type: "text_delta", text: piece },
          });
          deltas += 1;
        }
        content.push({ type: "text", text: block.text, citations: null });
      } else if (block.type === "tool_use") {
        const id = block.id ?? `toolu_fake_${this.id}_${index}`;
        await this.emit({
          type: "content_block_start",
          index,
          content_block: { type: "tool_use", id, name: block.name, input: {} },
        } as unknown as LlmEvent);
        const json = JSON.stringify(block.input);
        const half = Math.ceil(json.length / 2);
        for (const partial of [json.slice(0, half), json.slice(half)]) {
          await this.emit({
            type: "content_block_delta",
            index,
            delta: { type: "input_json_delta", partial_json: partial },
          });
        }
        content.push({ type: "tool_use", id, name: block.name, input: block.input });
      } else {
        await this.emit({
          type: "content_block_start",
          index,
          content_block: { type: "thinking", thinking: "", signature: "" },
        } as unknown as LlmEvent);
        await this.emit({
          type: "content_block_delta",
          index,
          delta: { type: "signature_delta", signature: "fake-signature" },
        });
        content.push({ type: "thinking", thinking: "", signature: "fake-signature" });
      }
      await this.emit({ type: "content_block_stop", index });
    }
    await this.emit({
      type: "message_delta",
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: usage.output_tokens },
    } as unknown as LlmEvent);
    await this.emit({ type: "message_stop" });
    return {
      id: this.id,
      type: "message",
      role: "assistant",
      model: this.model,
      content,
      stop_reason: stopReason,
      stop_sequence: null,
      usage,
    } as unknown as LlmResponse;
  }

  /** Espera o cancelamento; nunca termina sozinha. */
  private hang(): Promise<never> {
    return new Promise((_, reject) => {
      const fail = () => reject(new Anthropic.APIUserAbortError());
      if (this.controller.signal.aborted) fail();
      else this.controller.signal.addEventListener("abort", fail, { once: true });
    });
  }
}

export class FakeAnthropicClient extends AnthropicClient {
  readonly calls: FakeCall[] = [];
  private script: FakeTurn[] = [];
  private sequence = 0;

  /** Enfileira as próximas respostas, na ordem das chamadas. */
  reply(...turns: FakeTurn[]): this {
    this.script.push(...turns);
    return this;
  }

  /** Respostas roteirizadas que ainda não foram usadas. */
  get pending(): number {
    return this.script.length;
  }

  reset(): void {
    this.calls.length = 0;
    this.script = [];
  }

  stream(request: LlmRequest, options: LlmStreamOptions = {}): LlmStream {
    const turn = this.script.shift();
    if (!turn) throw new Error("FakeAnthropicClient: chamada sem resposta roteirizada");
    const call: FakeCall = { request: structuredClone(request), options, aborted: false };
    this.calls.push(call);
    this.sequence += 1;
    return new FakeStream(turn, request.model, options.signal, call, `msg_fake_${this.sequence}`);
  }
}
