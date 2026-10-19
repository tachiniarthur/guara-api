import { Injectable } from "@nestjs/common";
import { NotImplementedError } from "../not-implemented.error";

/**
 * Anthropic (Claude) para os assistentes. Só o contrato nesta etapa: a implementação real vai
 * usar o SDK oficial (`@anthropic-ai/sdk`), e o modelo vem de configuração, não do código.
 */

export interface LlmToolDefinition {
  name: string;
  description: string;
  /** JSON Schema da entrada (gerado a partir do schema zod da tool). */
  inputSchema: Record<string, unknown>;
}

export type LlmMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: LlmToolCall[] }
  | { role: "tool"; toolCallId: string; content: string; isError?: boolean };

export interface LlmToolCall {
  id: string;
  name: string;
  input: unknown;
}

export interface LlmRequest {
  system: string;
  messages: LlmMessage[];
  tools?: LlmToolDefinition[];
  maxTokens: number;
}

export interface LlmResponse {
  text: string;
  toolCalls: LlmToolCall[];
  stopReason: "end_turn" | "tool_use" | "max_tokens" | "refusal" | "other";
  usage: { inputTokens: number; outputTokens: number };
}

export abstract class AnthropicClient {
  abstract createMessage(request: LlmRequest): Promise<LlmResponse>;
  abstract streamMessage(request: LlmRequest): AsyncIterable<string>;
}

@Injectable()
export class NotImplementedAnthropicClient implements AnthropicClient {
  createMessage(): Promise<LlmResponse> {
    throw new NotImplementedError("anthropic", "createMessage");
  }
  streamMessage(): AsyncIterable<string> {
    throw new NotImplementedError("anthropic", "streamMessage");
  }
}
