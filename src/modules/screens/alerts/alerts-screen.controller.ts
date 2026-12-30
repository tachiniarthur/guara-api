import { Controller, Get, Param } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type AlertsScreenResponse,
  type PriceAlertScreenResponse,
  type PriceAlertsScreenResponse,
  alertsScreenResponseSchema,
  priceAlertIdParamSchema,
  priceAlertScreenResponseSchema,
  priceAlertsScreenResponseSchema,
} from "@/shared/schemas";
import { AlertsScreenService } from "./alerts-screen.service";

class AlertsScreenDto extends createZodDto(alertsScreenResponseSchema) {}
class PriceAlertsScreenDto extends createZodDto(priceAlertsScreenResponseSchema) {}
class PriceAlertIdParamDto extends createZodDto(priceAlertIdParamSchema) {}
class PriceAlertScreenDto extends createZodDto(priceAlertScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens")
export class AlertsScreenController {
  constructor(private readonly alertsScreen: AlertsScreenService) {}

  @Get("alerts")
  @ApiOperation({ summary: "Tetos do mês, alertas de preço ativos e histórico de avisos" })
  @ZodResponse({ type: AlertsScreenDto })
  getOverview(@CurrentUser() userId: string): Promise<AlertsScreenResponse> {
    return this.alertsScreen.getOverview(userId);
  }

  @Get("price-alerts")
  @ApiOperation({ summary: "Todos os alertas de preço ativos" })
  @ZodResponse({ type: PriceAlertsScreenDto })
  listPriceAlerts(@CurrentUser() userId: string): Promise<PriceAlertsScreenResponse> {
    return this.alertsScreen.listPriceAlerts(userId);
  }

  @Get("price-alerts/:id")
  @ApiOperation({ summary: "Um alerta de preço e a cotação dos últimos 30 dias" })
  @ZodResponse({ type: PriceAlertScreenDto })
  getPriceAlert(
    @CurrentUser() userId: string,
    @Param() params: PriceAlertIdParamDto,
  ): Promise<PriceAlertScreenResponse> {
    return this.alertsScreen.getPriceAlert(userId, params.id);
  }
}
