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
  type LlmTool,
  type LlmToolResult,
  type LlmToolUseBlock,
  type LlmUsage,
  isUpstreamError,
  llmErrorKind,
} from "@/integrations";
import { ASSISTANTS, type AssistantDefinition, ToolRegistry } from "@/modules/ai";
import {
  type AssistantId,
  ROUTER_ID,
  SPECIALIST_IDS,
  type TokenUsage,
  costUsd,
  countedTokens,
  estimateTokens,
  findPricing,
} from "@/shared/ai";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type { ChatBlock, ChatMessageStatus } from "@/shared/schemas";
import { ChatRepository, type NewAiUsage } from "./chat.repository";
import { toChatMessage } from "./chat.views";

/** Eventos do SSE da rota de mensagens (veja a descrição da rota no controller). */
export type ChatEvent = "message" | "assistant" | "delta" | "tool" | "reply" | "done" | "error";

export interface ChatSink {
  send(event: ChatEvent, data: unknown): void;
}

export interface RunInput {
  userId: string;
  conversationId: string;
  /** Quem atende: o do body, o da @menção ou o chat do Guará (que encaminha). */
  target: AssistantId;
  /** Assistentes do plano do usuário: o chat do Guará só encaminha para eles. */
  specialists: AssistantId[];
  /** Janela do histórico, terminando na mensagem nova do usuário. */
  history: LlmMessage[];
  now: Date;
}

/** Avisos do Guará gravados na mensagem (bloco `notice`), em pt-BR. */
export const CHAT_NOTICES = {
  interrupted: "A conexão caiu antes do fim e a resposta ficou incompleta.",
  timeout: "O assistente demorou demais para responder. Tente de novo em instantes.",
  truncated: "A resposta ficou longa demais e foi cortada. Tente pedir uma parte de cada vez.",
  rounds:
    "Parei por aqui: essa pergunta precisou de mais consultas do que o limite de uma mensagem. " +
    "Tente uma pergunta mais específica.",
  daily: DEFAULT_MESSAGES[ErrorCode.AI_USAGE_LIMIT_REACHED],
  refused: "Não posso ajudar com esse pedido.",
  busy: "Os assistentes estão com muita procura agora. Tente de novo em alguns minutos.",
  unavailable: "Os assistentes estão indisponíveis agora. Tente de novo em alguns minutos.",
} as const;

const CALL_ASSISTANT = "call_assistant";

/** A única tool do chat do Guará: passar a conversa para um dos assistentes do plano. */
function callAssistantTool(specialists: AssistantId[]): LlmTool {
  return {
    name: CALL_ASSISTANT,
    description:
      "Passa a pergunta do usuário para o assistente especialista do assunto, que responde com " +
      "os dados da conta. Use em vez de responder quando o pedido precisa de dados.",
    input_schema: {
      type: "object",
      properties: {
        assistant: { type: "string", enum: specialists },
        reason: { type: "string", description: "Em poucas palavras, por que esse assistente" },
      },
      required: ["assistant"],
    },
  };
}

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
  blocks: ChatBlock[];
  status: ChatMessageStatus;
  usage: Omit<NewAiUsage, "conversationId" | "messageId">[];
  delegateTo: AssistantId | null;
}

/**
 * Responde uma mensagem do usuário com os assistentes, em streaming. O chat do Guará (modelo menor)
 * responde ou encaminha (`call_assistant`); o especialista roda o loop de tools. Travas: tokens
 * por resposta, rodadas de tool por mensagem, prazo total e teto diário. Cliente que fecha a
 * conexão cancela a chamada; o que já veio é gravado como `interrupted`. Nenhuma falha vira
 * 500: tudo termina numa mensagem gravada com um aviso em pt-BR.
 */
@Injectable()
export class AssistantRunner {
  private readonly logger = new Logger(AssistantRunner.name);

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
      const delegateTo = await this.reply(run, ASSISTANTS[input.target], null);
      if (delegateTo) await this.reply(run, ASSISTANTS[delegateTo], ROUTER_ID);
    } finally {
      clearTimeout(timer);
      clientSignal.removeEventListener("abort", onClose);
    }
  }

  /** Uma resposta de um assistente. Devolve o assistente, se o chat do Guará encaminhou. */
  private async reply(
    run: Run,
    assistant: AssistantDefinition,
    calledBy: AssistantId | null,
  ): Promise<AssistantId | null> {
    run.sink.send("assistant", { assistant: assistant.id, name: assistant.name, calledBy });
    const outcome: Outcome = {
      texts: [],
      blocks: [],
      status: "complete",
      usage: [],
      delegateTo: null,
    };

    if (assistant.unavailable) {
      // Sem chamada ao modelo: nada a gastar.
      run.sink.send("delta", { text: assistant.unavailable });
      outcome.texts.push(assistant.unavailable);
      outcome.blocks.push({ type: "text", text: assistant.unavailable });
      outcome.status = "unavailable";
      await this.save(run, assistant.id, calledBy, outcome);
      return null;
    }

    const messages: LlmMessage[] = [
      ...run.input.history,
      { role: "system", content: this.contextNote(run.input, assistant, calledBy) },
    ];
    const maxRounds = this.config.get("AI_MAX_TOOL_ROUNDS");
    for (let round = 1; ; round += 1) {
      // A primeira chamada já passou pela checagem do `prepareMessage`; as outras (rodadas de
      // tool e o assistente chamado pelo chat do Guará) checam de novo.
      if (run.calls > 0 && (await this.overDailyLimit(run))) {
        this.stop(outcome, "limit_reached", CHAT_NOTICES.daily);
        break;
      }
      const message = await this.call(
        run,
        assistant,
        this.request(assistant, messages, run.input.specialists),
        outcome,
      );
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

      if (assistant.tier === "router") {
        outcome.delegateTo = delegation(toolUses, run.input.specialists);
        break;
      }
      if (round >= maxRounds) {
        this.stop(outcome, "limit_reached", CHAT_NOTICES.rounds);
        break;
      }
      messages.push({ role: "assistant", content: message.content });
      const results = await Promise.all(
        toolUses.map((block) => this.execute(run, assistant, block)),
      );
      messages.push({ role: "user", content: results });
    }

    await this.save(run, assistant.id, calledBy, outcome);
    return outcome.delegateTo;
  }

  private request(
    assistant: AssistantDefinition,
    messages: LlmMessage[],
    specialists: AssistantId[],
  ): LlmRequest {
    const router = assistant.tier === "router";
    const tools = router
      ? specialists.length > 0
        ? [callAssistantTool(specialists)]
        : []
      : this.registry.definitions(assistant.tools);
    return {
      model: this.config.get(router ? "AI_ROUTER_MODEL" : "AI_ASSISTANT_MODEL"),
      max_tokens: this.config.get(router ? "AI_ROUTER_MAX_TOKENS" : "AI_ASSISTANT_MAX_TOKENS"),
      // Prefixo estável (tools em ordem de nome, sistema sem data): ponto de cache no sistema e
      // cache automático no fim da conversa.
      system: [{ type: "text", text: assistant.system, cache_control: { type: "ephemeral" } }],
      cache_control: { type: "ephemeral" },
      messages,
      ...(tools.length > 0 ? { tools } : {}),
      // O chat do Guará só conversa e encaminha: sem pensamento e esforço baixo. Assistentes:
      // pensamento só entre as tools (o mínimo do modelo de assistentes) e esforço médio.
      thinking: router ? { type: "disabled" } : { type: "between_tools" },
      output_config: { effort: router ? "low" : "medium" },
    };
  }

  /**
   * Data de hoje (e, para quem encaminha, os assistentes fora do plano) numa mensagem de sistema
   * no fim, para não mudar o prefixo em cache.
   */
  private contextNote(
    input: RunInput,
    assistant: AssistantDefinition,
    calledBy: AssistantId | null,
  ): string {
    const [year, month, day] = dayKeyInSaoPaulo(input.now).split("-");
    const note = `Hoje é ${day}/${month}/${year} (horário de Brasília).`;
    if (calledBy) {
      return `${note} O chat do ${ASSISTANTS[calledBy].name} passou esta conversa para você: responda a última mensagem do usuário.`;
    }
    const offPlan = SPECIALIST_IDS.filter((id) => !input.specialists.includes(id));
    if (assistant.tier !== "router" || offPlan.length === 0) return note;
    const names = offPlan.map((id) => `${ASSISTANTS[id].name} (${ASSISTANTS[id].role})`);
    return (
      `${note} Fora do plano do usuário: ${names.join("; ")}. Sobre esses assuntos, responda ` +
      "você mesmo, de forma simples e geral, sem dados da conta e sem encaminhar."
    );
  }

  /** Uma chamada ao modelo em streaming. `null` se falhou (o motivo fica em `outcome`). */
  private async call(
    run: Run,
    assistant: AssistantDefinition,
    request: LlmRequest,
    outcome: Outcome,
  ): Promise<LlmResponse | null> {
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
          if (event.content_block.name !== CALL_ASSISTANT) {
            run.sink.send("tool", { assistant: assistant.id, name: event.content_block.name });
          }
        } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          streamed += event.delta.text;
          run.sink.send("delta", { text: event.delta.text });
        }
      }
      const message = await stream.finalMessage();
      this.track(run, outcome, assistant.id, message.model, usageOf(message.usage), false);
      for (const block of message.content) {
        if (block.type === "text" && block.text) {
          outcome.texts.push(block.text);
          outcome.blocks.push({ type: "text", text: block.text });
        } else if (block.type === "tool_use" && block.name !== CALL_ASSISTANT) {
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
          assistant.id,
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
        this.logger.warn({ kind, assistant: assistant.id }, "falha na chamada ao modelo");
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

  private track(
    run: Run,
    outcome: Outcome,
    assistant: AssistantId,
    model: string,
    usage: TokenUsage,
    estimated: boolean,
  ) {
    run.pendingTokens += countedTokens(usage);
    outcome.usage.push({
      assistant,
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
  private async execute(
    run: Run,
    assistant: AssistantDefinition,
    block: LlmToolUseBlock,
  ): Promise<LlmToolResult> {
    const failure = (content: string): LlmToolResult => ({
      type: "tool_result",
      tool_use_id: block.id,
      is_error: true,
      content,
    });
    if (!assistant.tools.includes(block.name)) {
      return failure(`A ferramenta ${block.name} não está disponível para este assistente.`);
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
   * Grava a resposta e o uso numa transação e manda a mensagem gravada (`reply`). O chat do
   * Guará que só encaminhou, sem texto, não vira mensagem; o uso dele fica sem `message_id`.
   */
  private async save(
    run: Run,
    assistant: AssistantId,
    calledBy: AssistantId | null,
    outcome: Outcome,
  ): Promise<void> {
    const { userId, conversationId } = run.input;
    const text = outcome.texts.join("\n\n").trim();
    const keep = outcome.blocks.length > 0 || !outcome.delegateTo;
    const message = await this.database.withUser(userId, async (tx) => {
      const row = keep
        ? await this.repository.insertMessage(tx, userId, conversationId, {
            role: "assistant",
            assistant,
            calledBy,
            blocks: outcome.blocks.length > 0 ? outcome.blocks : [{ type: "text", text: "" }],
            contentText: text,
            status: outcome.status,
          })
        : null;
      await this.repository.insertUsage(
        tx,
        userId,
        outcome.usage.map((usage) => ({ ...usage, conversationId, messageId: row?.id ?? null })),
      );
      await this.repository.updateConversation(tx, userId, conversationId, {
        lastMessageAt: new Date(),
      });
      return row;
    });
    if (message) run.sink.send("reply", { message: toChatMessage(message) });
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

/**
 * O especialista pedido no `call_assistant`; `null` se a chamada não faz sentido ou se ele não
 * está no plano.
 */
function delegation(toolUses: LlmToolUseBlock[], specialists: AssistantId[]): AssistantId | null {
  const call = toolUses.find((block) => block.name === CALL_ASSISTANT);
  const target = (call?.input as { assistant?: unknown } | undefined)?.assistant;
  return specialists.find((id) => id === target) ?? null;
}

function noticeFor(kind: LlmErrorKind): string {
  if (kind === "timeout") return CHAT_NOTICES.timeout;
  if (kind === "rate_limited" || kind === "overloaded") return CHAT_NOTICES.busy;
  return CHAT_NOTICES.unavailable;
}
