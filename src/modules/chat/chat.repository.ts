import { Injectable } from "@nestjs/common";
import { and, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { conversations, chatMessages, aiUsage } = schema;

export type ConversationRow = typeof conversations.$inferSelect;
/** Sem a coluna `search` (o índice da busca), que ninguém lê e é do tamanho do texto. */
export type ChatMessageRow = Omit<typeof chatMessages.$inferSelect, "search">;
export type NewChatMessage = Omit<
  typeof chatMessages.$inferInsert,
  "id" | "userId" | "conversationId" | "createdAt" | "search"
>;
export type NewAiUsage = Omit<typeof aiUsage.$inferInsert, "id" | "userId" | "createdAt">;

/** Timestamps truncados em ms para paginar (veja o comentário de `toCursorPage`). */
const lastMessageAtMs = sql`date_trunc('milliseconds', ${conversations.lastMessageAt})`;
const messageCreatedAtMs = sql`date_trunc('milliseconds', ${chatMessages.createdAt})`;

const { search: _search, ...messageColumns } = getTableColumns(chatMessages);

export interface SearchHit {
  conversationId: string;
  conversationTitle: string;
  messageId: string;
  role: string;
  snippet: string;
  createdAt: Date;
}

/** SQL do chat. Todo método recebe o executor do `withUser()` e filtra por `userId`. */
@Injectable()
export class ChatRepository {
  async insertConversation(
    db: DbExecutor,
    userId: string,
    title: string,
  ): Promise<ConversationRow> {
    const [row] = await db.insert(conversations).values({ userId, title }).returning();
    return row!;
  }

  listConversations(
    db: DbExecutor,
    userId: string,
    options: { limit: number; after?: { lastMessageAt: Date; id: string } },
  ): Promise<ConversationRow[]> {
    return db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.userId, userId),
          options.after
            ? sql`(${lastMessageAtMs}, ${conversations.id}) < (${options.after.lastMessageAt.toISOString()}::timestamptz, ${options.after.id}::uuid)`
            : undefined,
        ),
      )
      .orderBy(desc(lastMessageAtMs), desc(conversations.id))
      .limit(options.limit + 1);
  }

  async findConversation(
    db: DbExecutor,
    userId: string,
    id: string,
  ): Promise<ConversationRow | null> {
    const [row] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.userId, userId), eq(conversations.id, id)))
      .limit(1);
    return row ?? null;
  }

  async updateConversation(
    db: DbExecutor,
    userId: string,
    id: string,
    patch: { title?: string; lastMessageAt?: Date },
  ): Promise<ConversationRow | null> {
    const [row] = await db
      .update(conversations)
      .set(patch)
      .where(and(eq(conversations.userId, userId), eq(conversations.id, id)))
      .returning();
    return row ?? null;
  }

  async deleteConversation(db: DbExecutor, userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(conversations)
      .where(and(eq(conversations.userId, userId), eq(conversations.id, id)))
      .returning({ id: conversations.id });
    return rows.length > 0;
  }

  async insertMessage(
    db: DbExecutor,
    userId: string,
    conversationId: string,
    values: NewChatMessage,
  ): Promise<ChatMessageRow> {
    const [row] = await db
      .insert(chatMessages)
      .values({ ...values, userId, conversationId })
      .returning(messageColumns);
    return row!;
  }

  /** Página por `created_at desc, id desc` (a mais nova primeiro). Busca `limit + 1`. */
  listMessages(
    db: DbExecutor,
    userId: string,
    conversationId: string,
    options: { limit: number; before?: { createdAt: Date; id: string } },
  ): Promise<ChatMessageRow[]> {
    return db
      .select(messageColumns)
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.userId, userId),
          eq(chatMessages.conversationId, conversationId),
          options.before
            ? sql`(${messageCreatedAtMs}, ${chatMessages.id}) < (${options.before.createdAt.toISOString()}::timestamptz, ${options.before.id}::uuid)`
            : undefined,
        ),
      )
      .orderBy(desc(messageCreatedAtMs), desc(chatMessages.id))
      .limit(options.limit + 1);
  }

  /**
   * Busca em português nas mensagens do usuário (`websearch_to_tsquery`: aceita "frase" e
   * -termo), da mais relevante para a menos, com o trecho marcado por « e ».
   */
  search(db: DbExecutor, userId: string, q: string, limit: number): Promise<SearchHit[]> {
    const query = sql`websearch_to_tsquery('portuguese', ${q})`;
    return db
      .select({
        conversationId: chatMessages.conversationId,
        conversationTitle: conversations.title,
        messageId: chatMessages.id,
        role: chatMessages.role,
        snippet: sql<string>`ts_headline('portuguese', ${chatMessages.contentText}, ${query}, 'StartSel=«, StopSel=», MaxWords=30, MinWords=10, MaxFragments=2')`,
        createdAt: chatMessages.createdAt,
      })
      .from(chatMessages)
      .innerJoin(conversations, eq(conversations.id, chatMessages.conversationId))
      .where(and(eq(chatMessages.userId, userId), sql`${chatMessages.search} @@ ${query}`))
      .orderBy(desc(sql`ts_rank(${chatMessages.search}, ${query})`), desc(chatMessages.createdAt))
      .limit(limit);
  }

  async insertUsage(db: DbExecutor, userId: string, rows: NewAiUsage[]): Promise<void> {
    if (rows.length === 0) return;
    await db.insert(aiUsage).values(rows.map((row) => ({ ...row, userId })));
  }

  /** Tokens que contam no teto (entrada + escrita de cache + saída) no dia. */
  async usedTokensOn(db: DbExecutor, userId: string, day: string): Promise<number> {
    const [row] = await db
      .select({
        total: sql<string>`coalesce(sum(${aiUsage.inputTokens} + ${aiUsage.cacheCreationInputTokens} + ${aiUsage.outputTokens}), 0)`,
      })
      .from(aiUsage)
      .where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, day)));
    return Number(row?.total ?? 0);
  }
}
