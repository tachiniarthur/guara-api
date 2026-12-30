import { Injectable, Logger } from "@nestjs/common";
import { z } from "zod";
import { AppException, DEFAULT_MESSAGES, ErrorCode } from "@/common/errors";
import { PlanFeature, PlanLimitsService } from "@/common/plans";
import { decodeCursor, toCursorPage } from "@/common/http";
import { AppConfig } from "@/config";
import { CacheService } from "@/infra/cache";
import { Database } from "@/infra/database";
import { ToolRegistry } from "@/modules/ai";
import { type HistoryMessage, historyWindow } from "@/shared/ai";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import type {
  ChatMessage,
  ChatMessageListResponse,
  ChatSearchQuery,
  ChatSearchResponse,
  ChatUsageResponse,
  Conversation,
  ConversationListResponse,
  CreateConversationRequest,
  CursorPaginationQuery,
} from "@/shared/schemas";
import { ChatRunner, type ChatSink, type RunInput } from "./chat-runner";
import { type ChatMessageRow, ChatRepository } from "./chat.repository";
import { toChatMessage, toConversation, toSearchResult } from "./chat.views";

const DEFAULT_TITLE = "Nova conversa";
const TITLE_LENGTH = 60;
/** Mensagens lidas para montar a janela do histórico (o corte fino é por tokens). */
const HISTORY_SCAN = 50;
/** Folga do lock de uma mensagem em andamento além do prazo total (`AI_TIMEOUT_MS`). */
const RUN_LOCK_SLACK_SECONDS = 60;
const BUSY_MESSAGE = "Espere a resposta anterior terminar antes de mandar outra mensagem.";

const conversationCursor = z.object({ lastMessageAt: z.coerce.date(), id: z.uuid() });
const messageCursor = z.object({ createdAt: z.coerce.date(), id: z.uuid() });

/** A pergunta já validada e gravada, pronta para a resposta. */
interface StartedMessage {
  userMessage: ChatMessage;
  run: RunInput;
  /** Perguntas do mês já com esta e o limite do plano. */
  questions: { used: number; limit: number | null };
}

export interface AskInput {
  userId: string;
  conversationId: string;
  content: string;
  /** Abortado quando o cliente fecha a conexão. */
  signal: AbortSignal;
  /** Abre o streaming; chamado só depois de a pergunta ser aceita e gravada. */
  openStream: () => ChatSink;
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

/** Conversas com o Lobo Guará, histórico, busca e uso do dia. */
@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly database: Database,
    private readonly repository: ChatRepository,
    private readonly runner: ChatRunner,
    private readonly config: AppConfig,
    private readonly cache: CacheService,
    private readonly plans: PlanLimitsService,
    private readonly tools: ToolRegistry,
  ) {}

  async createConversation(
    userId: string,
    body: CreateConversationRequest,
    now = new Date(),
  ): Promise<Conversation> {
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.insertConversation(tx, userId, body.title ?? DEFAULT_TITLE),
    );
    return toConversation(row, now);
  }

  async listConversations(
    userId: string,
    query: CursorPaginationQuery,
    now = new Date(),
  ): Promise<ConversationListResponse> {
    const after = query.cursor ? decodeCursor(query.cursor, conversationCursor) : undefined;
    const rows = await this.database.withUser(userId, (tx) =>
      this.repository.listConversations(tx, userId, { limit: query.limit, after }),
    );
    return toCursorPage(
      rows,
      query.limit,
      (row) => ({ lastMessageAt: row.lastMessageAt.toISOString(), id: row.id }),
      (row) => toConversation(row, now),
    );
  }

  async getConversation(userId: string, id: string, now = new Date()): Promise<Conversation> {
    return toConversation(await this.findConversation(userId, id), now);
  }

  async renameConversation(
    userId: string,
    id: string,
    title: string,
    now = new Date(),
  ): Promise<Conversation> {
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.updateConversation(tx, userId, id, { title }),
    );
    if (!row) throw AppException.notFound("Conversa não encontrada.");
    return toConversation(row, now);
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
      (row) => this.toMessage(row),
    );
  }

  async search(
    userId: string,
    query: ChatSearchQuery,
    now = new Date(),
  ): Promise<ChatSearchResponse> {
    const hits = await this.database.withUser(userId, (tx) =>
      this.repository.search(tx, userId, query.q, query.limit),
    );
    return { data: hits.map((hit) => toSearchResult(hit, now)) };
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
   * Recebe a pergunta e responde em streaming. Uma por vez por usuário: com outra em andamento,
   * 409 (perguntas simultâneas passariam juntas pela checagem do teto diário). Falha antes de o
   * streaming abrir (conversa, teto, plano) é lançada; depois, vira o evento `error`. O TTL do lock
   * cobre um processo que caia no meio.
   */
  async ask(input: AskInput, now = new Date()): Promise<void> {
    const { userId, conversationId } = input;
    const conversation = await this.findConversation(userId, conversationId);
    const lockKey = runLockKey(userId);
    const lockToken = await this.cache.acquireLock(lockKey, this.runLockTtlSeconds());
    if (!lockToken) throw AppException.conflict(BUSY_MESSAGE);
    try {
      const started = await this.startMessage(input, conversation.title, now);
      const sink = input.openStream();
      await this.respond(started, sink, input.signal).catch((error: unknown) => {
        this.logger.error({ err: error, conversationId }, "falha no chat");
        sink.send("error", {
          code: ErrorCode.INTERNAL_ERROR,
          message: DEFAULT_MESSAGES[ErrorCode.INTERNAL_ERROR],
        });
      });
    } finally {
      await this.cache
        .releaseLock(lockKey, lockToken)
        .catch((error: unknown) =>
          this.logger.error({ err: error }, "falha ao soltar o lock do chat"),
        );
    }
  }

  /** Maior que o prazo total de uma mensagem, com folga para tools e gravação. */
  runLockTtlSeconds(): number {
    return Math.ceil(this.config.get("AI_TIMEOUT_MS") / 1000) + RUN_LOCK_SLACK_SECONDS;
  }

  private async respond(
    started: StartedMessage,
    sink: ChatSink,
    signal: AbortSignal,
  ): Promise<void> {
    sink.send("message", { message: started.userMessage });
    await this.runner.run(started.run, sink, signal);
    const { usedTokens, limitTokens } = await this.usage(started.run.userId, started.run.now);
    sink.send("done", {
      usage: {
        usedTokens,
        limitTokens,
        questionsUsed: started.questions.used,
        questionsLimit: started.questions.limit,
      },
    });
  }

  /**
   * Confere o teto diário (estourado: 429 em pt-BR, sem chamar o modelo), conta a pergunta do mês,
   * grava a mensagem do usuário e monta a janela do histórico.
   */
  private async startMessage(
    { userId, conversationId, content }: AskInput,
    conversationTitle: string,
    now: Date,
  ): Promise<StartedMessage> {
    const used = await this.usedTokens(userId, dayKeyInSaoPaulo(now));
    if (used >= this.config.get("AI_DAILY_TOKEN_LIMIT")) {
      throw new AppException(ErrorCode.AI_USAGE_LIMIT_REACHED);
    }
    // Conta a pergunta do mês (no limite: 403 PLAN_LIMIT_REACHED, sem gravar a mensagem).
    const questions = await this.plans.consume(userId, PlanFeature.AI_QUESTIONS, now);

    const { userMessage, recent } = await this.database.withUser(userId, async (tx) => {
      const row = await this.repository.insertMessage(tx, userId, conversationId, {
        role: "user",
        blocks: [{ type: "text", text: content }],
        contentText: content,
        status: "complete",
      });
      await this.repository.updateConversation(tx, userId, conversationId, {
        lastMessageAt: row.createdAt,
        ...(conversationTitle === DEFAULT_TITLE ? { title: titleFrom(content) } : {}),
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
      userMessage: this.toMessage(userMessage),
      run: {
        userId,
        conversationId,
        history: history.map((message) => ({ role: message.role, content: message.text })),
        now,
      },
      questions,
    };
  }

  private toMessage(row: ChatMessageRow): ChatMessage {
    return toChatMessage(row, (name) => this.tools.labelOf(name));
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
