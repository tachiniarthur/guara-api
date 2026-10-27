import { Module } from "@nestjs/common";
import { AssistantRunner } from "./assistant-runner";
import { ChatController } from "./chat.controller";
import { ChatRepository } from "./chat.repository";
import { ChatService } from "./chat.service";

/**
 * Chat do Guará (que encaminha) com os seis assistentes (Capivara, Pacu, Caramelo, Onça, Tamanduá e
 * Quero-quero). As tools vêm do `ToolRegistry`, registradas por cada módulo de domínio.
 */
@Module({
  controllers: [ChatController],
  providers: [ChatService, ChatRepository, AssistantRunner],
  exports: [ChatService],
})
export class ChatModule {}
