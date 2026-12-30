import { Injectable, Logger } from "@nestjs/common";
import { ZodError } from "zod";
import { AppException, DEFAULT_MESSAGES, ErrorCode } from "@/common/errors";
import { AI_MODEL_PRICES } from "@/config/ai-pricing";
import { AppConfig } from "@/config";
import { Database } from "@/infra/database";
import {
  AnthropicClient,
  type LlmErrorKind,
  type LlmMessage,
  type LlmRequest,
  type LlmResponse,
  type LlmToolResult,
  type LlmToolUseBlock,
  type LlmUsage,
  isUpstreamError,
  llmErrorKind,
} from "@/integrations";
import { GUARA, ToolRegistry } from "@/modules/ai";
import { type TokenUsage, costUsd, countedTokens, estimateTokens, findPricing } from "@/shared/ai";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type { ChatMessageStatus } from "@/shared/schemas";
import { ChatRepository, type NewAiUsage } from "./chat.repository";
import { type StoredChatBlock, toChatMessage } from "./chat.views";

/** Eventos do SSE da rota de mensagens (veja a descrição da rota no controller). */
export type ChatEvent = "message" | "delta" | "tool" | "reply" | "done" | "error";

export interface ChatSink {
  send(event: ChatEvent, data: unknown): void;
}

export interface RunInput {
  userId: string;
  conversationId: string;
  /** Janela do histórico, terminando na mensagem nova do usuário. */
  history: LlmMessage[];
  now: Date;
}

/** Avisos do Guará gravados na mensagem (bloco `notice`), em pt-BR. */
export const CHAT_NOTICES = {
  interrupted: "A conexão caiu antes do fim e a resposta ficou incompleta.",
  timeout: "O Guará demorou demais para responder. Tente de novo em instantes.",
  truncated: "A resposta ficou longa demais e foi cortada. Tente pedir uma parte de cada vez.",
  rounds:
    "Parei por aqui: essa pergunta precisou de mais consultas do que o limite de uma mensagem. " +
    "Tente uma pergunta mais específica.",
  daily: DEFAULT_MESSAGES[ErrorCode.AI_USAGE_LIMIT_REACHED],
  refused: "Não posso ajudar com esse pedido.",
  busy: "O Guará está com muita procura agora. Tente de novo em alguns minutos.",
  unavailable: "O Guará está indisponível agora. Tente de novo em alguns minutos.",
} as const;

/** Estado de uma mensagem do usuário: cancelamento, prazo e tokens ainda não gravados. */
interface Run {
  input: RunInput;
  sink: ChatSink;
  signal: AbortSignal;
  deadline: number;
  timedOut: () => boolean;
  /** Tokens já gastos nesta mensagem (contam no teto antes de gravados). */
  pendingTokens: number;
  /** Chamadas ao modelo já feitas nesta mensagem. */
  calls: number;
}

interface Outcome {
  texts: string[];
  blocks: StoredChatBlock[];
  status: ChatMessageStatus;
  usage: Omit<NewAiUsage, "conversationId" | "messageId">[];
}

/**
 * Responde uma mensagem do usuário com o Lobo Guará, em streaming, rodando o loop de tools. Travas: tokens
 * por resposta, rodadas de tool por mensagem, prazo total e teto diário. Cliente que fecha a
 * conexão cancela a chamada; o que já veio é gravado como `interrupted`. Nenhuma falha vira
 * 500: tudo termina numa mensagem gravada com um aviso em pt-BR.
 */
@Injectable()
export class ChatRunner {
  private readonly logger = new Logger(ChatRunner.name);

  constructor(
    private readonly anthropic: AnthropicClient,
    private readonly registry: ToolRegistry,
    private readonly config: AppConfig,
    private readonly database: Database,
    private readonly repository: ChatRepository,
  ) {}

  async run(input: RunInput, sink: ChatSink, clientSignal: AbortSignal): Promise<void> {
    const controller = new AbortController();
    let timedOut = false;
    const timeoutMs = this.config.get("AI_TIMEOUT_MS");
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onClose = () => controller.abort();
    if (clientSignal.aborted) controller.abort();
    clientSignal.addEventListener("abort", onClose, { once: true });
    const run: Run = {
      input,
      sink,
      signal: controller.signal,
      deadline: Date.now() + timeoutMs,
      timedOut: () => timedOut,
      pendingTokens: 0,
      calls: 0,
    };
    try {
      await this.reply(run);
    } finally {
      clearTimeout(timer);
      clientSignal.removeEventListener("abort", onClose);
    }
  }

  /** A resposta do Guará: chamadas ao modelo e às tools até a resposta final. */
  private async reply(run: Run): Promise<void> {
    const outcome: Outcome = { texts: [], blocks: [], status: "complete", usage: [] };
    const messages: LlmMessage[] = [
      ...run.input.history,
      { role: "system", content: this.contextNote(run.input) },
    ];
    const maxRounds = this.config.get("AI_MAX_TOOL_ROUNDS");
    for (let round = 1; ; round += 1) {
      // A primeira chamada já passou pela checagem do `prepareMessage`; as rodadas de tool
      // checam de novo.
      if (run.calls > 0 && (await this.overDailyLimit(run))) {
        this.stop(outcome, "limit_reached", CHAT_NOTICES.daily);
        break;
      }
      const message = await this.call(run, this.request(messages), outcome);
      if (!message) break;

      if (
        message.stop_reason === "max_tokens" ||
        message.stop_reason === "model_context_window_exceeded"
      ) {
        // Nunca roda tool com entrada cortada.
        this.stop(outcome, "truncated", CHAT_NOTICES.truncated);
        break;
      }
      if (message.stop_reason === "refusal") {
        this.stop(outcome, "refused", CHAT_NOTICES.refused);
        break;
      }
      const toolUses = message.content.filter(
        (block): block is LlmToolUseBlock => block.type === "tool_use",
      );
      if (message.stop_reason !== "tool_use" || toolUses.length === 0) break;

      if (round >= maxRounds) {
        this.stop(outcome, "limit_reached", CHAT_NOTICES.rounds);
        break;
      }
      messages.push({ role: "assistant", content: message.content });
      const results = await Promise.all(toolUses.map((block) => this.execute(run, block)));
      messages.push({ role: "user", content: results });
    }

    await this.save(run, outcome);
  }

  private request(messages: LlmMessage[]): LlmRequest {
    const tools = this.registry.definitions(GUARA.tools);
    return {
      model: this.config.get("AI_ASSISTANT_MODEL"),
      max_tokens: this.config.get("AI_ASSISTANT_MAX_TOKENS"),
      // Prefixo estável (tools em ordem de nome, sistema sem data): ponto de cache no sistema e
      // cache automático no fim da conversa.
      system: [{ type: "text", text: GUARA.system, cache_control: { type: "ephemeral" } }],
      cache_control: { type: "ephemeral" },
      messages,
      ...(tools.length > 0 ? { tools } : {}),
      // Pensamento só entre as tools (o mínimo do modelo) e esforço médio.
      thinking: { type: "between_tools" },
      output_config: { effort: "medium" },
    };
  }

  /** Data de hoje numa mensagem de sistema no fim, para não mudar o prefixo em cache. */
  private contextNote(input: RunInput): string {
    const [year, month, day] = dayKeyInSaoPaulo(input.now).split("-");
    return `Hoje é ${day}/${month}/${year} (horário de Brasília).`;
  }

  /** Uma chamada ao modelo em streaming. `null` se falhou (o motivo fica em `outcome`). */
  private async call(run: Run, request: LlmRequest, outcome: Outcome): Promise<LlmResponse | null> {
    if (run.signal.aborted) {
      this.stopAborted(run, outcome);
      return null;
    }
    let started: LlmUsage | null = null;
    let streamed = "";
    run.calls += 1;
    try {
      const stream = this.anthropic.stream(request, {
        signal: run.signal,
        timeoutMs: Math.max(1_000, run.deadline - Date.now()),
      });
      for await (const event of stream) {
        if (event.type === "message_start") {
          started = event.message.usage;
        } else if (
          event.type === "content_block_start" &&
          event.content_block.type === "tool_use"
        ) {
          const { name } = event.content_block;
          run.sink.send("tool", { name, label: this.registry.labelOf(name) });
        } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          streamed += event.delta.text;
          run.sink.send("delta", { text: event.delta.text });
        }
      }
      const message = await stream.finalMessage();
      this.track(run, outcome, message.model, usageOf(message.usage), false);
      for (const block of message.content) {
        if (block.type === "text" && block.text) {
          outcome.texts.push(block.text);
          outcome.blocks.push({ type: "text", text: block.text });
        } else if (block.type === "tool_use") {
          outcome.blocks.push({ type: "tool_call", name: block.name });
        }
      }
      return message;
    } catch (error) {
      const kind = llmErrorKind(error);
      if (started || kind === "aborted" || kind === "timeout") {
        // Cortada no meio: a saída conta como `max_tokens` (o máximo que ela pode ter custado).
        // O que chegou pelo streaming subestima: o pensamento é cobrado e pode nem vir no
        // streaming. A entrada é a do `message_start` ou, sem ele, estimada pelo pedido.
        this.track(
          run,
          outcome,
          request.model,
          {
            ...(started
              ? usageOf(started)
              : {
                  inputTokens: estimateTokens(JSON.stringify(request)),
                  cacheCreationInputTokens: 0,
                  cacheReadInputTokens: 0,
                }),
            outputTokens: request.max_tokens,
          },
          true,
        );
      }
      if (streamed) {
        outcome.texts.push(streamed);
        outcome.blocks.push({ type: "text", text: streamed });
      }
      if (kind === "aborted" && !run.timedOut()) this.stopAborted(run, outcome);
      else this.stop(outcome, "error", noticeFor(run.timedOut() ? "timeout" : kind));
      if (kind !== "aborted") {
        this.logger.warn({ kind }, "falha na chamada ao modelo");
      }
      return null;
    }
  }

  private stopAborted(run: Run, outcome: Outcome) {
    if (run.timedOut()) this.stop(outcome, "error", CHAT_NOTICES.timeout);
    else this.stop(outcome, "interrupted", CHAT_NOTICES.interrupted);
  }

  private stop(outcome: Outcome, status: ChatMessageStatus, notice: string) {
    outcome.status = status;
    outcome.blocks.push({ type: "notice", text: notice });
  }

  private track(run: Run, outcome: Outcome, model: string, usage: TokenUsage, estimated: boolean) {
    run.pendingTokens += countedTokens(usage);
    outcome.usage.push({
      model,
      ...usage,
      estimated,
      costUsd: costUsd(usage, findPricing(AI_MODEL_PRICES, model)),
      day: dayKeyInSaoPaulo(run.input.now),
    });
  }

  private async overDailyLimit(run: Run): Promise<boolean> {
    const { userId, now } = run.input;
    const used = await this.database.withUser(userId, (tx) =>
      this.repository.usedTokensOn(tx, userId, dayKeyInSaoPaulo(now)),
    );
    return used + run.pendingTokens >= this.config.get("AI_DAILY_TOKEN_LIMIT");
  }

  /**
   * Executa uma tool pedida pelo modelo, sempre com o `userId` da sessão. Erro volta ao modelo
   * como `is_error` (ele explica ao usuário); nada aqui derruba a resposta.
   */
  private async execute(run: Run, block: LlmToolUseBlock): Promise<LlmToolResult> {
    const failure = (content: string): LlmToolResult => ({
      type: "tool_result",
      tool_use_id: block.id,
      is_error: true,
      content,
    });
    if (!GUARA.tools.includes(block.name)) {
      return failure(`A ferramenta ${block.name} não está disponível.`);
    }
    try {
      const result = await this.registry.execute(
        block.name,
        { userId: run.input.userId },
        block.input,
      );
      return { type: "tool_result", tool_use_id: block.id, content: JSON.stringify(result) };
    } catch (error) {
      if (error instanceof ZodError) {
        const issues = error.issues.map((i) => `${i.path.join(".") || "entrada"}: ${i.message}`);
        return failure(`Entrada inválida. ${issues.join("; ")}`);
      }
      if (error instanceof AppException) {
        const issues = (error.details as { issues?: { path: string; message: string }[] } | null)
          ?.issues;
        const detail = issues?.map((i) => `${i.path}: ${i.message}`).join("; ");
        return failure(detail ? `${error.message} (${detail})` : error.message);
      }
      if (isUpstreamError(error)) {
        return failure("Esses dados estão indisponíveis agora: o serviço de origem não respondeu.");
      }
      this.logger.error({ err: error, tool: block.name }, "falha ao executar tool");
      return failure("Erro ao consultar esses dados.");
    }
  }

  /**
   * Grava a resposta e o uso numa transação e manda a mensagem gravada (`reply`). Se a pessoa
   * apagou a conversa no meio da resposta, fica só o uso: os tokens continuam no teto do dia.
   */
  private async save(run: Run, outcome: Outcome): Promise<void> {
    const { userId, conversationId } = run.input;
    const text = outcome.texts.join("\n\n").trim();
    const message = await this.database.withUser(userId, async (tx) => {
      const conversation = await this.repository.updateConversation(tx, userId, conversationId, {
        lastMessageAt: new Date(),
      });
      if (!conversation) {
        await this.repository.insertUsage(
          tx,
          userId,
          outcome.usage.map((usage) => ({ ...usage, conversationId: null, messageId: null })),
        );
        return null;
      }
      const row = await this.repository.insertMessage(tx, userId, conversationId, {
        role: "assistant",
        blocks: outcome.blocks.length > 0 ? outcome.blocks : [{ type: "text", text: "" }],
        contentText: text,
        status: outcome.status,
      });
      await this.repository.insertUsage(
        tx,
        userId,
        outcome.usage.map((usage) => ({ ...usage, conversationId, messageId: row.id })),
      );
      return row;
    });
    if (!message) return;
    run.sink.send("reply", {
      message: toChatMessage(message, (name) => this.registry.labelOf(name)),
    });
  }
}

function usageOf(usage: LlmUsage): TokenUsage {
  return {
    inputTokens: usage.input_tokens ?? 0,
    cacheCreationInputTokens: usage.cache_creation_input_tokens ?? 0,
    cacheReadInputTokens: usage.cache_read_input_tokens ?? 0,
    outputTokens: usage.output_tokens ?? 0,
  };
}

function noticeFor(kind: LlmErrorKind): string {
  if (kind === "timeout") return CHAT_NOTICES.timeout;
  if (kind === "rate_limited" || kind === "overloaded") return CHAT_NOTICES.busy;
  return CHAT_NOTICES.unavailable;
}
