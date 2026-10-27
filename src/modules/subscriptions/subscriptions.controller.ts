import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type Subscription,
  type SubscriptionListResponse,
  createSubscriptionRequestSchema,
  subscriptionIdParamSchema,
  subscriptionListQuerySchema,
  subscriptionListResponseSchema,
  subscriptionSchema,
  updateSubscriptionRequestSchema,
} from "@/shared/schemas";
import { SubscriptionsService } from "./subscriptions.service";

class SubscriptionDto extends createZodDto(subscriptionSchema) {}
class SubscriptionListDto extends createZodDto(subscriptionListResponseSchema) {}
class SubscriptionListQueryDto extends createZodDto(subscriptionListQuerySchema) {}
class SubscriptionIdParamDto extends createZodDto(subscriptionIdParamSchema) {}
class CreateSubscriptionDto extends createZodDto(createSubscriptionRequestSchema) {}
class UpdateSubscriptionDto extends createZodDto(updateSubscriptionRequestSchema) {}

@ApiTags("subscriptions")
@Controller("subscriptions")
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get()
  @ApiOperation({ summary: "Assinaturas, com o total por mês das ativas" })
  @ZodResponse({ type: SubscriptionListDto })
  list(
    @CurrentUser() userId: string,
    @Query() query: SubscriptionListQueryDto,
  ): Promise<SubscriptionListResponse> {
    return this.subscriptions.list(userId, query);
  }

  @Post()
  @ApiOperation({ summary: "Cadastra uma assinatura à mão" })
  @ZodResponse({ status: 201, type: SubscriptionDto })
  create(
    @CurrentUser() userId: string,
    @Body() body: CreateSubscriptionDto,
  ): Promise<Subscription> {
    return this.subscriptions.create(userId, body);
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Renomeia, confirma, ignora ou edita (manual) uma assinatura",
    description: '`status: "ignored"` = não é assinatura: ela não volta a ser detectada.',
  })
  @ZodResponse({ type: SubscriptionDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: SubscriptionIdParamDto,
    @Body() body: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    return this.subscriptions.update(userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Apaga uma assinatura cadastrada à mão" })
  remove(@CurrentUser() userId: string, @Param() params: SubscriptionIdParamDto): Promise<void> {
    return this.subscriptions.remove(userId, params.id);
  }
}
