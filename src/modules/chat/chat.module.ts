import { Module } from "@nestjs/common";
import { AiModule } from "@/modules/ai";
import { ChatRunner } from "./chat-runner";
import { ChatController } from "./chat.controller";
import { ChatRepository } from "./chat.repository";
import { ChatService } from "./chat.service";

/**
 * Chat com o Lobo Guará, o único assistente. As tools vêm do `ToolRegistry`, registradas por cada
 * módulo de domínio.
 */
@Module({
  imports: [AiModule],
  controllers: [ChatController],
  providers: [ChatService, ChatRepository, ChatRunner],
  exports: [ChatService],
})
export class ChatModule {}
