import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { AppException, ErrorCode } from "@/common/errors";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { decodeCursor, toCursorPage } from "@/common/http";
import { AppConfig } from "@/config";
import { CacheService } from "@/infra/cache";
import { Database } from "@/infra/database";
import { ASSISTANTS } from "@/modules/ai";
import { type HistoryMessage, historyWindow, mentionedAssistant } from "@/shared/ai";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type {
  AssistantListResponse,
  ChatMessage,
  ChatMessageListResponse,
  ChatSearchQuery,
  ChatSearchResponse,
  ChatUsageResponse,
  Conversation,
  ConversationListResponse,
  CreateConversationRequest,
  CursorPaginationQuery,
  SendChatMessageRequest,
} from "@/shared/schemas";
import { AssistantRunner, type ChatSink, type RunInput } from "./assistant-runner";
import { ChatRepository } from "./chat.repository";
import { toChatMessage, toConversation } from "./chat.views";

const DEFAULT_TITLE = "Nova conversa";
const TITLE_LENGTH = 60;
/** Mensagens lidas para montar a janela do histórico (o corte fino é por tokens). */
const HISTORY_SCAN = 50;
/** Folga do lock de uma mensagem em andamento além do prazo total (`AI_TIMEOUT_MS`). */
const RUN_LOCK_SLACK_SECONDS = 60;
const BUSY_MESSAGE = "Espere a resposta anterior terminar antes de mandar outra mensagem.";

const conversationCursor = z.object({ lastMessageAt: z.coerce.date(), id: z.uuid() });
const messageCursor = z.object({ createdAt: z.coerce.date(), id: z.uuid() });

/** O que a rota de mensagens já validou e gravou antes de abrir o streaming. */
export interface PreparedMessage {
  userMessage: ChatMessage;
  run: RunInput;
  /** Token do lock de mensagem em andamento; solte com `release` num `finally`. */
  lockToken: string;
  /** Perguntas do mês já com esta e o limite do plano. */
  questions: { used: number; limit: number | null };
}

const runLockKey = (userId: string) => `chat:run:${userId}`;

/** Título a partir da primeira mensagem: o começo dela, cortado numa palavra. */
function titleFrom(content: string): string {
  const flat = content.replace(/\s+/g, " ").trim();
  if (flat.length <= TITLE_LENGTH) return flat;
  const cut = flat.slice(0, TITLE_LENGTH);
  const space = cut.lastIndexOf(" ");
  return `${(space > 20 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Conversas com os assistentes, histórico, busca e uso do dia. */
@Injectable()
export class ChatService {
  constructor(
    private readonly database: Database,
    private readonly repository: ChatRepository,
    private readonly runner: AssistantRunner,
    private readonly config: AppConfig,
    private readonly cache: CacheService,
    private readonly plans: PlanLimitsService,
  ) {}

  assistants(): AssistantListResponse {
    return {
      data: Object.values(ASSISTANTS).map((assistant) => ({
        id: assistant.id,
        name: assistant.name,
        role: assistant.role,
        available: assistant.unavailable === null,
      })),
    };
  }

  async createConversation(userId: string, body: CreateConversationRequest): Promise<Conversation> {
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.insertConversation(tx, userId, body.title ?? DEFAULT_TITLE),
    );
    return toConversation(row);
  }

  async listConversations(
    userId: string,
    query: CursorPaginationQuery,
  ): Promise<ConversationListResponse> {
    const after = query.cursor ? decodeCursor(query.cursor, conversationCursor) : undefined;
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.listConversations(tx, userId, { limit: query.limit, after }),
    );
    return toCursorPage(
      rows,
      query.limit,
      (row) => ({ lastMessageAt: row.lastMessageAt.toISOString(), id: row.id }),
      toConversation,
    );
  }

  async getConversation(userId: string, id: string): Promise<Conversation> {
    return toConversation(await this.findConversation(userId, id));
  }

  async renameConversation(userId: string, id: string, title: string): Promise<Conversation> {
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.updateConversation(tx, userId, id, { title }),
    );
    if (!row) throw AppException.notFound("Conversa não encontrada.");
    return toConversation(row);
  }

  async removeConversation(userId: string, id: string): Promise<void> {
    const removed = await this.database.withUser(userId, (tx) =>
      this.repository.deleteConversation(tx, userId, id),
    );
    if (!removed) throw AppException.notFound("Conversa não encontrada.");
  }

  async listMessages(
    userId: string,
    conversationId: string,
    query: CursorPaginationQuery,
  ): Promise<ChatMessageListResponse> {
    await this.findConversation(userId, conversationId);
    const before = query.cursor ? decodeCursor(query.cursor, messageCursor) : undefined;
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.listMessages(tx, userId, conversationId, { limit: query.limit, before }),
    );
    return toCursorPage(
      rows,
      query.limit,
      (row) => ({ createdAt: row.createdAt.toISOString(), id: row.id }),
      toChatMessage,
    );
  }

  async search(userId: string, query: ChatSearchQuery): Promise<ChatSearchResponse> {
    const hits = await this.database.withUser(userId, (tx) =>
      this.repository.search(tx, userId, query.q, query.limit),
    );
    return {
      data: hits.map((hit) => ({
        ...hit,
        role: hit.role as "user" | "assistant",
        assistant: hit.assistant as ChatSearchResponse["data"][number]["assistant"],
        createdAt: hit.createdAt.toISOString(),
      })),
    };
  }

  async usage(userId: string, now = new Date()): Promise<ChatUsageResponse> {
    const day = dayKeyInSaoPaulo(now);
    const used = await this.usedTokens(userId, day);
    const limit = this.config.get("AI_DAILY_TOKEN_LIMIT");
    return {
      day,
      usedTokens: used,
      limitTokens: limit,
      remainingTokens: Math.max(0, limit - used),
    };
  }

  /**
   * Antes do streaming: confere a conversa, pega o lock de mensagem em andamento (409 se já há
   * outra), confere o teto diário (estourado: 429 em pt-BR, sem chamar o modelo), grava a
   * mensagem do usuário e monta a janela do histórico. Quem chama solta o lock com `release`
   * num `finally` (o TTL cobre um processo que caia no meio).
   */
  async prepareMessage(
    userId: string,
    conversationId: string,
    body: SendChatMessageRequest,
    now = new Date(),
  ): Promise<PreparedMessage> {
    const conversation = await this.findConversation(userId, conversationId);
    // Uma mensagem por vez por usuário: mensagens simultâneas passariam juntas pela checagem
    // do teto diário.
    const lockToken = await this.cache.acquireLock(runLockKey(userId), this.runLockTtlSeconds());
    if (!lockToken) throw AppException.conflict(BUSY_MESSAGE);
    try {
      const started = await this.startMessage(
        userId,
        conversationId,
        conversation.title,
        body,
        now,
      );
      return { ...started, lockToken };
    } catch (error) {
      await this.cache.releaseLock(runLockKey(userId), lockToken);
      throw error;
    }
  }

  /** O streaming da resposta (depois de `prepareMessage`). */
  async respond(prepared: PreparedMessage, sink: ChatSink, signal: AbortSignal): Promise<void> {
    sink.send("message", { message: prepared.userMessage });
    await this.runner.run(prepared.run, sink, signal);
    const { usedTokens, limitTokens } = await this.usage(prepared.run.userId, prepared.run.now);
    sink.send("done", {
      usage: {
        usedTokens,
        limitTokens,
        questionsUsed: prepared.questions.used,
        questionsLimit: prepared.questions.limit,
      },
    });
  }

  /** Solta o lock de mensagem em andamento (só se ainda for desta mensagem). */
  release(prepared: PreparedMessage): Promise<void> {
    return this.cache.releaseLock(runLockKey(prepared.run.userId), prepared.lockToken);
  }

  /** Maior que o prazo total de uma mensagem, com folga para tools e gravação. */
  runLockTtlSeconds(): number {
    return Math.ceil(this.config.get("AI_TIMEOUT_MS") / 1000) + RUN_LOCK_SLACK_SECONDS;
  }

  private async startMessage(
    userId: string,
    conversationId: string,
    conversationTitle: string,
    body: SendChatMessageRequest,
    now: Date,
  ): Promise<Omit<PreparedMessage, "lockToken">> {
    const used = await this.usedTokens(userId, dayKeyInSaoPaulo(now));
    if (used >= this.config.get("AI_DAILY_TOKEN_LIMIT")) {
      throw new AppException(ErrorCode.AI_USAGE_LIMIT_REACHED);
    }
    // A Capivara também é escolhida no plano, mas é quem encaminha: fica fora da lista de
    // especialistas para quem ela pode passar a conversa.
    const specialists = (await this.plans.activeSpecialists(userId, now)).filter(
      (id) => id !== "capivara",
    );
    // Assistente fora do plano: a Capivara atende, de forma mais simples.
    const asked = body.assistant ?? mentionedAssistant(body.content) ?? "capivara";
    const target = asked === "capivara" || specialists.includes(asked) ? asked : "capivara";
    // Conta a pergunta do mês (no limite: 403 PLAN_LIMIT_REACHED, sem gravar a mensagem).
    const questions = await this.plans.consume(userId, PlanFeature.AI_QUESTIONS, now);

    const { userMessage, recent } = await this.database.withUser(userId, async (tx) => {
      const row = await this.repository.insertMessage(tx, userId, conversationId, {
        role: "user",
        assistant: null,
        calledBy: null,
        blocks: [{ type: "text", text: body.content }],
        contentText: body.content,
        status: "complete",
      });
      await this.repository.updateConversation(tx, userId, conversationId, {
        lastMessageAt: row.createdAt,
        ...(conversationTitle === DEFAULT_TITLE ? { title: titleFrom(body.content) } : {}),
      });
      const rows = await this.repository.listMessages(tx, userId, conversationId, {
        limit: HISTORY_SCAN,
      });
      return { userMessage: row, recent: rows };
    });

    const history = historyWindow(
      recent
        .slice(0, HISTORY_SCAN)
        .reverse()
        .map((row): HistoryMessage => ({
          role: row.role as HistoryMessage["role"],
          text: row.contentText,
        })),
      this.config.get("AI_HISTORY_MAX_TOKENS"),
    );
    return {
      userMessage: toChatMessage(userMessage),
      run: {
        userId,
        conversationId,
        target,
        specialists,
        history: history.map((message) => ({ role: message.role, content: message.text })),
        now,
      },
      questions,
    };
  }

  private usedTokens(userId: string, day: string): Promise<number> {
    return this.database.withUser(userId, (tx) => this.repository.usedTokensOn(tx, userId, day));
  }

  private async findConversation(userId: string, id: string) {
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.findConversation(tx, userId, id),
    );
    if (!row) throw AppException.notFound("Conversa não encontrada.");
    return row;
  }
}
