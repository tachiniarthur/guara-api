import { Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { WithoutPlan } from "@/common/plans";
import {
  type NotificationListResponse,
  type TestNotificationResponse,
  type UnreadCountResponse,
  notificationIdParamSchema,
  notificationListQuerySchema,
  notificationListResponseSchema,
  testNotificationResponseSchema,
  unreadCountResponseSchema,
} from "@/shared/schemas";
import { InboxService } from "./inbox.service";

class NotificationListQueryDto extends createZodDto(notificationListQuerySchema) {}
class NotificationListDto extends createZodDto(notificationListResponseSchema) {}
class UnreadCountDto extends createZodDto(unreadCountResponseSchema) {}
class NotificationIdParamDto extends createZodDto(notificationIdParamSchema) {}
class TestNotificationDto extends createZodDto(testNotificationResponseSchema) {}

@ApiTags("notifications")
@Controller("notifications")
@WithoutPlan()
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get()
  @ApiOperation({ summary: "Inbox de notificações, da mais recente para a mais antiga" })
  @ZodResponse({ type: NotificationListDto })
  list(
    @CurrentUser() userId: string,
    @Query() query: NotificationListQueryDto,
  ): Promise<NotificationListResponse> {
    return this.inbox.list(userId, query);
  }

  @Get("unread-count")
  @ApiOperation({ summary: "Quantas notificações não lidas (para o badge)" })
  @ZodResponse({ type: UnreadCountDto })
  unreadCount(@CurrentUser() userId: string): Promise<UnreadCountResponse> {
    return this.inbox.unreadCount(userId);
  }

  @Post("read-all")
  @HttpCode(204)
  @ApiOperation({ summary: "Marca todas como lidas" })
  markAllRead(@CurrentUser() userId: string): Promise<void> {
    return this.inbox.markAllRead(userId);
  }

  @Post("test")
  @ApiOperation({
    summary: "Envia um push de teste para os aparelhos do usuário",
    description: "Só fora de produção (em produção responde 404).",
  })
  @ZodResponse({ status: 201, type: TestNotificationDto })
  sendTest(@CurrentUser() userId: string): Promise<TestNotificationResponse> {
    return this.inbox.sendTest(userId);
  }

  @Post(":id/read")
  @HttpCode(204)
  @ApiOperation({ summary: "Marca uma notificação como lida (idempotente)" })
  markRead(@CurrentUser() userId: string, @Param() params: NotificationIdParamDto): Promise<void> {
    return this.inbox.markRead(userId, params.id);
  }
}
