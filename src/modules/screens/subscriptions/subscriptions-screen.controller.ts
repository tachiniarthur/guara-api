import { Controller, Get, Param } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type SubscriptionCalendarScreenResponse,
  type SubscriptionDetailScreenResponse,
  type SubscriptionsScreenResponse,
  subscriptionCalendarScreenResponseSchema,
  subscriptionDetailScreenResponseSchema,
  subscriptionIdParamSchema,
  subscriptionsScreenResponseSchema,
} from "@/shared/schemas";
import { SubscriptionsScreenService } from "./subscriptions-screen.service";

class SubscriptionsScreenDto extends createZodDto(subscriptionsScreenResponseSchema) {}
class SubscriptionCalendarScreenDto extends createZodDto(
  subscriptionCalendarScreenResponseSchema,
) {}
class SubscriptionIdParamDto extends createZodDto(subscriptionIdParamSchema) {}
class SubscriptionDetailScreenDto extends createZodDto(subscriptionDetailScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens/subscriptions")
export class SubscriptionsScreenController {
  constructor(private readonly subscriptionsScreen: SubscriptionsScreenService) {}

  @Get()
  @ApiOperation({ summary: "Assinaturas ativas, com o resumo e as cobranças do mês" })
  @ZodResponse({ type: SubscriptionsScreenDto })
  getOverview(@CurrentUser() userId: string): Promise<SubscriptionsScreenResponse> {
    return this.subscriptionsScreen.getOverview(userId);
  }

  @Get("calendar")
  @ApiOperation({ summary: "Calendário de cobranças, do mês atual aos 11 seguintes" })
  @ZodResponse({ type: SubscriptionCalendarScreenDto })
  getCalendar(@CurrentUser() userId: string): Promise<SubscriptionCalendarScreenResponse> {
    return this.subscriptionsScreen.getCalendar(userId);
  }

  @Get(":id")
  @ApiOperation({ summary: "Uma assinatura ativa ou parada, com o histórico de cobranças" })
  @ZodResponse({ type: SubscriptionDetailScreenDto })
  getDetail(
    @CurrentUser() userId: string,
    @Param() params: SubscriptionIdParamDto,
  ): Promise<SubscriptionDetailScreenResponse> {
    return this.subscriptionsScreen.getDetail(userId, params.id);
  }
}
