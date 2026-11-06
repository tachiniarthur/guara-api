import { eq } from "drizzle-orm";
import { schema } from "@/infra/database";
import type { Seeder } from "./seeder";

const { chatMessages, conversations } = schema;

/**
 * Conversas de exemplo com os assistentes (histórico do chat). Só se o usuário ainda não tem
 * nenhuma: conversa de verdade nunca é apagada nem misturada.
 */
export const ChatSeeder: Seeder = {
  name: "ChatSeeder",
  async run({ db, userId, now, data, log }) {
    const [existing] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.userId, userId))
      .limit(1);
    if (existing) return log("o usuário já tem conversas");
    for (const conversation of data.conversations) {
      const start = new Date(now.getTime() - conversation.daysAgo * 86_400_000 - 3_600_000);
      const at = (i: number) => new Date(start.getTime() + i * 45_000);
      const [row] = await db
        .insert(conversations)
        .values({
          userId,
          title: conversation.title,
          lastMessageAt: at(conversation.messages.length - 1),
          createdAt: start,
          updatedAt: at(conversation.messages.length - 1),
        })
        .returning({ id: conversations.id });
      await db.insert(chatMessages).values(
        conversation.messages.map((message, i) => ({
          userId,
          conversationId: row!.id,
          role: message.role,
          assistant: message.assistant,
          calledBy: message.role === "assistant" ? "guara" : null,
          blocks: [{ type: "text", text: message.text }],
          contentText: message.text,
          status: "complete",
          createdAt: at(i),
        })),
      );
    }
    log(`${data.conversations.length} conversas`);
  },
};
