import { type SQL, sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import {
  createdAtOnly,
  ownedParentPolicies,
  ownerPolicies,
  timestamps,
  userIdColumn,
} from "./_shared";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/** Conversa do chat com os assistentes. `last_message_at` ordena a lista. */
export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    title: text("title").notNull(),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    ...timestamps,
  },
  (t) => [
    index("conversations_user_id_last_message_at_idx").on(
      t.userId,
      t.lastMessageAt.desc(),
      t.id.desc(),
    ),
    ...ownerPolicies("conversations", t.userId),
  ],
).enableRLS();

/**
 * Mensagem do chat, gravada inteira de uma vez (a do assistente, no fim da resposta ou quando
 * ela é interrompida). `blocks` é o que o front mostra; `content_text` é o texto puro, usado no
 * histórico enviado ao modelo e na busca (`search`, full-text em português).
 */
export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    /** Quem respondeu (mensagens do assistente). */
    assistant: text("assistant"),
    /** Quem chamou o assistente (ex.: a Capivara encaminhou para o Pacu). */
    calledBy: text("called_by"),
    blocks: jsonb("blocks").$type<unknown[]>().notNull(),
    contentText: text("content_text").notNull(),
    status: text("status").notNull(),
    search: tsvector("search").generatedAlwaysAs(
      (): SQL => sql`to_tsvector('portuguese', ${chatMessages.contentText})`,
    ),
    ...createdAtOnly,
  },
  (t) => [
    index("chat_messages_conversation_id_created_at_idx").on(t.conversationId, t.createdAt, t.id),
    index("chat_messages_search_idx").using("gin", t.search),
    check("chat_messages_role_check", sql`${t.role} in ('user', 'assistant')`),
    check(
      "chat_messages_status_check",
      sql`${t.status} in ('complete', 'interrupted', 'truncated', 'limit_reached', 'refused', 'unavailable', 'error')`,
    ),
    ...ownerPolicies("chat_messages", t.userId),
    ...ownedParentPolicies("chat_messages", t.conversationId, {
      table: "conversations",
      id: "id",
      userId: "user_id",
    }),
  ],
).enableRLS();

/**
 * Uma linha por chamada ao modelo: tokens (entrada, saída e cache) e custo calculado pela
 * tabela de `config/ai-pricing.ts`. Soma do dia = teto diário. Apagar a conversa não apaga o
 * uso (o vínculo vira `null`), para o teto não zerar.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    messageId: uuid("message_id").references(() => chatMessages.id, { onDelete: "set null" }),
    assistant: text("assistant").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheCreationInputTokens: integer("cache_creation_input_tokens").notNull(),
    cacheReadInputTokens: integer("cache_read_input_tokens").notNull(),
    /** Chamada cancelada antes do fim: a saída (e talvez a entrada) é estimada. */
    estimated: boolean("estimated").notNull().default(false),
    /** US$; `null` se o modelo não está na tabela de preços. */
    costUsd: numeric("cost_usd", { precision: 14, scale: 8 }),
    /** Dia em America/Sao_Paulo, para o teto diário. */
    day: date("day", { mode: "string" }).notNull(),
    ...createdAtOnly,
  },
  (t) => [
    index("ai_usage_user_id_day_idx").on(t.userId, t.day),
    index("ai_usage_conversation_id_idx").on(t.conversationId),
    index("ai_usage_message_id_idx").on(t.messageId),
    ...ownerPolicies("ai_usage", t.userId),
    ...ownedParentPolicies("ai_usage", t.conversationId, {
      table: "conversations",
      id: "id",
      userId: "user_id",
      nullable: true,
      name: "conversation",
    }),
    ...ownedParentPolicies("ai_usage", t.messageId, {
      table: "chat_messages",
      id: "id",
      userId: "user_id",
      nullable: true,
      name: "message",
    }),
  ],
).enableRLS();

export type ConversationRow = typeof conversations.$inferSelect;
export type ChatMessageRow = typeof chatMessages.$inferSelect;
export type AiUsageRow = typeof aiUsage.$inferSelect;
