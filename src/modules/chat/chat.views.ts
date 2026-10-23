import type { AssistantId } from "@/shared/ai";
import type { ChatBlock, ChatMessage, ChatMessageStatus, Conversation } from "@/shared/schemas";
import type { ChatMessageRow, ConversationRow } from "./chat.repository";

export function toChatMessage(row: ChatMessageRow): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role as ChatMessage["role"],
    assistant: row.assistant as AssistantId | null,
    calledBy: row.calledBy as AssistantId | null,
    blocks: row.blocks as ChatBlock[],
    text: row.contentText,
    status: row.status as ChatMessageStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    title: row.title,
    lastMessageAt: row.lastMessageAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
