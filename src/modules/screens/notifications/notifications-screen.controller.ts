import { Controller, Get, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type NotificationItemsResponse,
  type NotificationsScreenResponse,
  notificationItemsQuerySchema,
  notificationItemsResponseSchema,
  notificationsScreenResponseSchema,
} from "@/shared/schemas";
import { NotificationsScreenService } from "./notifications-screen.service";

class NotificationsScreenDto extends createZodDto(notificationsScreenResponseSchema) {}
class NotificationItemsQueryDto extends createZodDto(notificationItemsQuerySchema) {}
class NotificationItemsDto extends createZodDto(notificationItemsResponseSchema) {}

@ApiTags("screens")
@Controller("screens/notifications")
export class NotificationsScreenController {
  constructor(private readonly notificationsScreen: NotificationsScreenService) {}

  @Get()
  @ApiOperation({ summary: "Não lidas, canais de aviso e os avisos do mês" })
  @ZodResponse({ type: NotificationsScreenDto })
  getSummary(@CurrentUser() userId: string): Promise<NotificationsScreenResponse> {
    return this.notificationsScreen.getSummary(userId);
  }

  @Get("items")
  @ApiOperation({ summary: "Avisos do mais novo ao mais antigo, por assunto e em páginas" })
  @ZodResponse({ type: NotificationItemsDto })
  listItems(
    @CurrentUser() userId: string,
    @Query() query: NotificationItemsQueryDto,
  ): Promise<NotificationItemsResponse> {
    return this.notificationsScreen.listItems(userId, query);
  }
}
