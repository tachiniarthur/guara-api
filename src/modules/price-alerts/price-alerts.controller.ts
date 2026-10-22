import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type PriceAlert,
  type PriceAlertListResponse,
  createPriceAlertRequestSchema,
  priceAlertIdParamSchema,
  priceAlertListQuerySchema,
  priceAlertListResponseSchema,
  priceAlertSchema,
  updatePriceAlertRequestSchema,
} from "@/shared/schemas";
import { PriceAlertsService } from "./price-alerts.service";

class PriceAlertDto extends createZodDto(priceAlertSchema) {}
class PriceAlertListDto extends createZodDto(priceAlertListResponseSchema) {}
class PriceAlertListQueryDto extends createZodDto(priceAlertListQuerySchema) {}
class PriceAlertIdParamDto extends createZodDto(priceAlertIdParamSchema) {}
class CreatePriceAlertDto extends createZodDto(createPriceAlertRequestSchema) {}
class UpdatePriceAlertDto extends createZodDto(updatePriceAlertRequestSchema) {}

@ApiTags("price-alerts")
@Controller("price-alerts")
export class PriceAlertsController {
  constructor(private readonly alerts: PriceAlertsService) {}

  @Get()
  @ApiOperation({ summary: "Alertas de preço com o preço atual e a distância até o alvo" })
  @ZodResponse({ type: PriceAlertListDto })
  list(
    @CurrentUser() userId: string,
    @Query() query: PriceAlertListQueryDto,
  ): Promise<PriceAlertListResponse> {
    return this.alerts.list(userId, query);
  }

  @Post()
  @ApiOperation({
    summary: "Cria um alerta de compra (quando cair a X) ou de venda (quando subir a X)",
    description:
      "Recusa (422) se o preço atual já satisfaz a condição; sem cotação no momento, aceita. " +
      "O número de alertas ativos segue o plano (`price_alerts`).",
  })
  @ZodResponse({ status: 201, type: PriceAlertDto })
  create(@CurrentUser() userId: string, @Body() body: CreatePriceAlertDto): Promise<PriceAlert> {
    return this.alerts.create(userId, body);
  }

  @Get(":id")
  @ApiOperation({ summary: "Um alerta" })
  @ZodResponse({ type: PriceAlertDto })
  get(@CurrentUser() userId: string, @Param() params: PriceAlertIdParamDto): Promise<PriceAlert> {
    return this.alerts.get(userId, params.id);
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Muda direção ou alvo de um alerta ativo",
    description: "Alerta disparado não volta a valer (409): crie outro.",
  })
  @ZodResponse({ type: PriceAlertDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: PriceAlertIdParamDto,
    @Body() body: UpdatePriceAlertDto,
  ): Promise<PriceAlert> {
    return this.alerts.update(userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Apaga o alerta" })
  remove(@CurrentUser() userId: string, @Param() params: PriceAlertIdParamDto): Promise<void> {
    return this.alerts.remove(userId, params.id);
  }
}
