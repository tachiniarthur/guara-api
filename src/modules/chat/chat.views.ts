import type {
  ChatBlock,
  ChatMessage,
  ChatMessageStatus,
  ChatSearchResponse,
  Conversation,
} from "@/shared/schemas";
import { conversationGroup, messageTimeLabel, startedLabel } from "./chat-labels";
import type { ChatMessageRow, ConversationRow, SearchHit } from "./chat.repository";

/** Bloco como fica gravado: o nome da tool, sem o rótulo (que pode mudar). */
export type StoredChatBlock =
  Exclude<ChatBlock, { type: "tool_call" }> | { type: "tool_call"; name: string };

/** @param toolLabel O que a tool consulta, em português ("suas metas"). */
export function toChatMessage(
  row: ChatMessageRow,
  toolLabel: (name: string) => string,
): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role as ChatMessage["role"],
    blocks: (row.blocks as StoredChatBlock[]).map((block) =>
      block.type === "tool_call" ? { ...block, label: toolLabel(block.name) } : block,
    ),
    text: row.contentText,
    status: row.status as ChatMessageStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toConversation(row: ConversationRow, now: Date): Conversation {
  return {
    id: row.id,
    title: row.title,
    group: conversationGroup(row.lastMessageAt, now),
    lastMessageLabel: messageTimeLabel(row.lastMessageAt, now),
    startedLabel: startedLabel(row.createdAt, now),
    lastMessageAt: row.lastMessageAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toSearchResult(hit: SearchHit, now: Date): ChatSearchResponse["data"][number] {
  return {
    ...hit,
    role: hit.role as ChatMessage["role"],
    createdAt: hit.createdAt.toISOString(),
    createdLabel: messageTimeLabel(hit.createdAt, now),
  };
}
