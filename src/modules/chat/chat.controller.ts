import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Logger,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { ApiOperation, ApiProduces, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { DEFAULT_MESSAGES, ErrorCode } from "@/common/errors";
import { PlanFeature, RequiresFeature } from "@/common/plans";
import {
  type AssistantListResponse,
  type ChatMessageListResponse,
  type ChatSearchResponse,
  type ChatUsageResponse,
  type Conversation,
  type ConversationListResponse,
  assistantListResponseSchema,
  chatMessageListQuerySchema,
  chatMessageListResponseSchema,
  chatSearchQuerySchema,
  chatSearchResponseSchema,
  chatUsageResponseSchema,
  conversationIdParamSchema,
  conversationListQuerySchema,
  conversationListResponseSchema,
  conversationSchema,
  createConversationRequestSchema,
  sendChatMessageRequestSchema,
  updateConversationRequestSchema,
} from "@/shared/schemas";
import type { ChatEvent, ChatSink } from "./assistant-runner";
import { ChatService } from "./chat.service";

class AssistantListDto extends createZodDto(assistantListResponseSchema) {}
class ConversationDto extends createZodDto(conversationSchema) {}
class ConversationListDto extends createZodDto(conversationListResponseSchema) {}
class ConversationListQueryDto extends createZodDto(conversationListQuerySchema) {}
class ConversationIdParamDto extends createZodDto(conversationIdParamSchema) {}
class CreateConversationDto extends createZodDto(createConversationRequestSchema) {}
class UpdateConversationDto extends createZodDto(updateConversationRequestSchema) {}
class ChatMessageListDto extends createZodDto(chatMessageListResponseSchema) {}
class ChatMessageListQueryDto extends createZodDto(chatMessageListQuerySchema) {}
class SendChatMessageDto extends createZodDto(sendChatMessageRequestSchema) {}
class ChatSearchQueryDto extends createZodDto(chatSearchQuerySchema) {}
class ChatSearchDto extends createZodDto(chatSearchResponseSchema) {}
class ChatUsageDto extends createZodDto(chatUsageResponseSchema) {}

const STREAM_DESCRIPTION = `Resposta em Server-Sent Events (\`event:\` + \`data:\` JSON), nesta ordem:

- \`message\` \`{ message }\`: a mensagem do usuário, já gravada;
- \`assistant\` \`{ assistant, name, calledBy }\`: um assistente começa a responder (o chat do Guará pode encaminhar: vem um segundo \`assistant\` com \`calledBy: "guara"\`);
- \`delta\` \`{ text }\`: pedaço do texto;
- \`tool\` \`{ assistant, name }\`: o assistente está consultando dados (ex.: \`list_goals\`);
- \`reply\` \`{ message }\`: a resposta gravada, com \`status\` e avisos em blocos \`notice\`;
- \`done\` \`{ usage: { usedTokens, limitTokens, questionsUsed, questionsLimit } }\`: fim (perguntas do mês já contando esta);
- \`error\` \`{ code, message }\`: só para falha inesperada; limites e falhas do modelo terminam numa \`reply\`.

Fechar a conexão cancela a chamada ao modelo; o que já tinha sido gerado fica gravado como \`interrupted\`. Teto diário estourado antes de começar: 429 \`AI_USAGE_LIMIT_REACHED\`, sem streaming. Perguntas do mês esgotadas: 403 \`PLAN_LIMIT_REACHED\` (\`ai_questions\`), sem gravar a mensagem. Assistente fora do plano: o chat do Guará atende, sem encaminhar. Uma mensagem por vez por usuário: com outra em andamento, 409 \`CONFLICT\`, sem gravar a nova.`;

/** Chat com os assistentes. Todas as rotas exigem o recurso `ai_assistant` do plano. */
@ApiTags("chat")
@Controller("chat")
@RequiresFeature(PlanFeature.AI_ASSISTANT)
export class ChatController {
  private readonly logger = new Logger(ChatController.name);

  constructor(private readonly chat: ChatService) {}

  @Get("assistants")
  @ApiOperation({ summary: "Os assistentes e quais já estão disponíveis" })
  @ZodResponse({ type: AssistantListDto })
  assistants(): AssistantListResponse {
    return this.chat.assistants();
  }

  @Get("usage")
  @ApiOperation({ summary: "Uso dos assistentes hoje (tokens) e o teto diário" })
  @ZodResponse({ type: ChatUsageDto })
  usage(@CurrentUser() userId: string): Promise<ChatUsageResponse> {
    return this.chat.usage(userId);
  }

  @Get("search")
  @ApiOperation({ summary: "Busca nas conversas (full-text em português)" })
  @ZodResponse({ type: ChatSearchDto })
  search(
    @CurrentUser() userId: string,
    @Query() query: ChatSearchQueryDto,
  ): Promise<ChatSearchResponse> {
    return this.chat.search(userId, query);
  }

  @Get("conversations")
  @ApiOperation({ summary: "Conversas, da mais recente para a mais antiga" })
  @ZodResponse({ type: ConversationListDto })
  list(
    @CurrentUser() userId: string,
    @Query() query: ConversationListQueryDto,
  ): Promise<ConversationListResponse> {
    return this.chat.listConversations(userId, query);
  }

  @Post("conversations")
  @ApiOperation({ summary: "Cria uma conversa" })
  @ZodResponse({ status: 201, type: ConversationDto })
  create(
    @CurrentUser() userId: string,
    @Body() body: CreateConversationDto,
  ): Promise<Conversation> {
    return this.chat.createConversation(userId, body);
  }

  @Get("conversations/:id")
  @ZodResponse({ type: ConversationDto })
  get(
    @CurrentUser() userId: string,
    @Param() params: ConversationIdParamDto,
  ): Promise<Conversation> {
    return this.chat.getConversation(userId, params.id);
  }

  @Patch("conversations/:id")
  @ApiOperation({ summary: "Renomeia a conversa" })
  @ZodResponse({ type: ConversationDto })
  rename(
    @CurrentUser() userId: string,
    @Param() params: ConversationIdParamDto,
    @Body() body: UpdateConversationDto,
  ): Promise<Conversation> {
    return this.chat.renameConversation(userId, params.id, body.title);
  }

  @Delete("conversations/:id")
  @HttpCode(204)
  @ApiOperation({ summary: "Apaga a conversa e as mensagens (o uso do dia continua contando)" })
  remove(@CurrentUser() userId: string, @Param() params: ConversationIdParamDto): Promise<void> {
    return this.chat.removeConversation(userId, params.id);
  }

  @Get("conversations/:id/messages")
  @ApiOperation({ summary: "Mensagens da conversa, da mais nova para a mais antiga" })
  @ZodResponse({ type: ChatMessageListDto })
  messages(
    @CurrentUser() userId: string,
    @Param() params: ConversationIdParamDto,
    @Query() query: ChatMessageListQueryDto,
  ): Promise<ChatMessageListResponse> {
    return this.chat.listMessages(userId, params.id, query);
  }

  @Post("conversations/:id/messages")
  @ApiOperation({
    summary: "Manda uma mensagem e recebe a resposta em streaming",
    description: STREAM_DESCRIPTION,
  })
  @ApiProduces("text/event-stream")
  @ApiResponse({ status: 200, description: "text/event-stream (veja a descrição)" })
  async send(
    @CurrentUser() userId: string,
    @Param() params: ConversationIdParamDto,
    @Body() body: SendChatMessageDto,
    @Res() res: Response,
  ): Promise<void> {
    // Erros daqui (conversa, lock, teto diário) saem em JSON pelo filtro global, antes do
    // streaming.
    const prepared = await this.chat.prepareMessage(userId, params.id, body);

    // Cliente que fecha a conexão cancela a chamada ao modelo (não paga resposta sem leitor).
    const controller = new AbortController();
    const sink: ChatSink = {
      send: (event: ChatEvent, data: unknown) => {
        if (res.writableEnded || res.destroyed) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      },
    };
    // Tudo depois do `prepareMessage` fica no try: o lock da mensagem sai no finally.
    try {
      res.status(200);
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();
      res.on("close", () => {
        if (!res.writableEnded) controller.abort();
      });
      await this.chat.respond(prepared, sink, controller.signal);
    } catch (error) {
      this.logger.error({ err: error, conversationId: params.id }, "falha no chat");
      sink.send("error", {
        code: ErrorCode.INTERNAL_ERROR,
        message: DEFAULT_MESSAGES[ErrorCode.INTERNAL_ERROR],
      });
    } finally {
      await this.chat
        .release(prepared)
        .catch((error: unknown) =>
          this.logger.error({ err: error }, "falha ao soltar o lock do chat"),
        );
      if (!res.writableEnded) res.end();
    }
  }
}
