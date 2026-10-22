import { z } from "zod";
import { ASSISTANT_IDS } from "../ai/assistants";
import { cursorPageSchema, cursorPaginationQuerySchema } from "./pagination.schema";

export const assistantIdSchema = z.enum(ASSISTANT_IDS);

export const CHAT_MESSAGE_STATUSES = [
  "complete",
  "interrupted",
  "truncated",
  "limit_reached",
  "refused",
  "unavailable",
  "error",
] as const;
export const chatMessageStatusSchema = z
  .enum(CHAT_MESSAGE_STATUSES)
  .describe(
    "complete; interrupted: a conexão caiu no meio (texto parcial); truncated: passou do " +
      "tamanho máximo; limit_reached: limite de consultas por mensagem ou teto diário; refused: " +
      "o modelo recusou; unavailable: assistente ainda não disponível; error: falha ao responder",
  );
export type ChatMessageStatus = z.output<typeof chatMessageStatusSchema>;

/** O que o front mostra de uma mensagem, na ordem. */
export const chatBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({
    type: z.literal("tool_call"),
    name: z.string().describe("Consulta feita pelo assistente (ex.: list_goals)"),
  }),
  z.object({
    type: z.literal("notice"),
    text: z.string().describe("Aviso do Guará (limite, interrupção, erro), não do modelo"),
  }),
]);
export type ChatBlock = z.output<typeof chatBlockSchema>;

export const chatMessageSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  role: z.enum(["user", "assistant"]),
  assistant: assistantIdSchema.nullable().describe("Quem respondeu (mensagens do assistente)"),
  calledBy: assistantIdSchema.nullable().describe("Quem chamou: a Capivara, ao encaminhar"),
  blocks: z.array(chatBlockSchema),
  text: z.string().describe("Texto puro (do usuário ou do modelo)"),
  status: chatMessageStatusSchema,
  createdAt: z.iso.datetime(),
});
export type ChatMessage = z.output<typeof chatMessageSchema>;

export const conversationSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  lastMessageAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Conversation = z.output<typeof conversationSchema>;

const title = z.string().trim().min(1).max(80);

export const createConversationRequestSchema = z.strictObject({
  title: title.optional().describe("Padrão: o começo da primeira mensagem"),
});
export type CreateConversationRequest = z.output<typeof createConversationRequestSchema>;

export const updateConversationRequestSchema = z.strictObject({ title });
export type UpdateConversationRequest = z.output<typeof updateConversationRequestSchema>;

export const conversationIdParamSchema = z.object({ id: z.uuid() });

export const conversationListQuerySchema = cursorPaginationQuerySchema;
export const conversationListResponseSchema = cursorPageSchema(conversationSchema);
export type ConversationListResponse = z.output<typeof conversationListResponseSchema>;

export const chatMessageListQuerySchema = cursorPaginationQuerySchema;
export const chatMessageListResponseSchema = cursorPageSchema(chatMessageSchema).describe(
  "Da mais nova para a mais antiga",
);
export type ChatMessageListResponse = z.output<typeof chatMessageListResponseSchema>;

export const CHAT_MESSAGE_MAX_LENGTH = 4_000;

export const sendChatMessageRequestSchema = z.strictObject({
  content: z.string().trim().min(1).max(CHAT_MESSAGE_MAX_LENGTH),
  assistant: assistantIdSchema
    .optional()
    .describe("Fala direto com este assistente. Sem ele, vale a @menção no texto ou a Capivara"),
});
export type SendChatMessageRequest = z.output<typeof sendChatMessageRequestSchema>;

export const chatSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(200).describe('Busca em português (aceita "frase" e -termo)'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ChatSearchQuery = z.output<typeof chatSearchQuerySchema>;

export const chatSearchResponseSchema = z.object({
  data: z.array(
    z.object({
      conversationId: z.uuid(),
      conversationTitle: z.string(),
      messageId: z.uuid(),
      role: z.enum(["user", "assistant"]),
      assistant: assistantIdSchema.nullable(),
      snippet: z.string().describe("Trecho com os termos entre « e »"),
      createdAt: z.iso.datetime(),
    }),
  ),
});
export type ChatSearchResponse = z.output<typeof chatSearchResponseSchema>;

export const assistantListResponseSchema = z.object({
  data: z.array(
    z.object({
      id: assistantIdSchema,
      name: z.string(),
      role: z.string(),
      available: z.boolean(),
    }),
  ),
});
export type AssistantListResponse = z.output<typeof assistantListResponseSchema>;

export const chatUsageResponseSchema = z.object({
  day: z.iso.date().describe("Dia de São Paulo"),
  usedTokens: z.number().int(),
  limitTokens: z.number().int(),
  remainingTokens: z.number().int(),
});
export type ChatUsageResponse = z.output<typeof chatUsageResponseSchema>;
