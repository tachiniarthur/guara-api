import Anthropic from "@anthropic-ai/sdk";
import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { type FetchFn, HTTP_FETCH } from "../http";

/**
 * Anthropic (Claude) para os assistentes, pelo SDK oficial (`@anthropic-ai/sdk`). Os tipos do
 * SDK são reexportados com nomes `Llm*`, para os módulos não importarem o SDK direto. Os
 * modelos vêm de configuração (`AI_ROUTER_MODEL`, `AI_ASSISTANT_MODEL`), nunca do código.
 */

export type LlmRequest = Anthropic.MessageStreamParams;
export type LlmMessage = Anthropic.MessageParam;
export type LlmTool = Anthropic.Tool;
export type LlmEvent = Anthropic.MessageStreamEvent;
export type LlmResponse = Anthropic.Message;
export type LlmContentBlock = Anthropic.ContentBlock;
export type LlmToolUseBlock = Anthropic.ToolUseBlock;
export type LlmToolResult = Anthropic.ToolResultBlockParam;
export type LlmUsage = Anthropic.Usage;

export interface LlmStreamOptions {
  /** Cancela a chamada (ex.: o cliente fechou a conexão). */
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Uma resposta em streaming: os eventos, a mensagem final e o cancelamento. */
export interface LlmStream extends AsyncIterable<LlmEvent> {
  /** A mensagem completa; rejeita se a chamada falhar ou for cancelada. */
  finalMessage(): Promise<LlmResponse>;
  abort(): void;
}

export abstract class AnthropicClient {
  abstract stream(request: LlmRequest, options?: LlmStreamOptions): LlmStream;
}

/** Sem `ANTHROPIC_API_KEY` (dev): os assistentes respondem que estão indisponíveis. */
export class AnthropicNotConfiguredError extends Error {
  constructor() {
    super("ANTHROPIC_API_KEY não configurada");
    this.name = "AnthropicNotConfiguredError";
  }
}

export type LlmErrorKind =
  | "aborted"
  | "timeout"
  | "rate_limited"
  | "overloaded"
  | "auth"
  | "bad_request"
  | "not_configured"
  | "unavailable";

/** Classifica um erro da chamada, para o chat escolher a mensagem ao usuário. */
export function llmErrorKind(error: unknown): LlmErrorKind {
  if (error instanceof AnthropicNotConfiguredError) return "not_configured";
  if (error instanceof Anthropic.APIUserAbortError) return "aborted";
  if (error instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  if (error instanceof Anthropic.APIError) {
    if (error.status === 429 || error.type === "rate_limit_error") return "rate_limited";
    if (error.status === 529 || error.type === "overloaded_error") return "overloaded";
    if (error.status === 401 || error.status === 403) return "auth";
    if (error.status === 400 || error.status === 413 || error.status === 422) return "bad_request";
  }
  return "unavailable";
}

@Injectable()
export class SdkAnthropicClient extends AnthropicClient {
  private readonly client: Anthropic | null;

  constructor(config: AppConfig, @Inject(HTTP_FETCH) fetchFn: FetchFn) {
    super();
    const apiKey = config.get("ANTHROPIC_API_KEY");
    this.client = apiKey
      ? new Anthropic({
          apiKey,
          // O `fetch` comum (em NODE_ENV=test ele recusa qualquer chamada).
          fetch: (input, init) =>
            fetchFn(input instanceof Request ? input.url : String(input), init),
          // Uma nova tentativa só: o chat tem prazo total por mensagem (`AI_TIMEOUT_MS`).
          maxRetries: 1,
        })
      : null;
  }

  stream(request: LlmRequest, options: LlmStreamOptions = {}): LlmStream {
    if (!this.client) throw new AnthropicNotConfiguredError();
    // `timeout: undefined` o SDK recusa ("timeout must be an integer").
    return this.client.messages.stream(request, {
      signal: options.signal,
      ...(options.timeoutMs === undefined ? {} : { timeout: options.timeoutMs }),
    });
  }
}
