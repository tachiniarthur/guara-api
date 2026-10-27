import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { WithoutPlan } from "@/common/plans";
import {
  type Device,
  type DeviceListResponse,
  type NotificationSettingsResponse,
  deviceIdParamSchema,
  deviceListResponseSchema,
  deviceSchema,
  notificationSettingsSchema,
  registerDeviceRequestSchema,
  updateNotificationSettingsRequestSchema,
} from "@/shared/schemas";
import { NotificationsService } from "./notifications.service";

class DeviceDto extends createZodDto(deviceSchema) {}
class DeviceListDto extends createZodDto(deviceListResponseSchema) {}
class DeviceIdParamDto extends createZodDto(deviceIdParamSchema) {}
class RegisterDeviceDto extends createZodDto(registerDeviceRequestSchema) {}
class NotificationSettingsDto extends createZodDto(notificationSettingsSchema) {}
class UpdateNotificationSettingsDto extends createZodDto(updateNotificationSettingsRequestSchema) {}

@ApiTags("notifications")
@Controller("me")
@WithoutPlan()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get("devices")
  @ApiOperation({ summary: "Aparelhos registrados para push" })
  @ZodResponse({ type: DeviceListDto })
  listDevices(@CurrentUser() userId: string): Promise<DeviceListResponse> {
    return this.notifications.listDevices(userId);
  }

  @Post("devices")
  @ApiOperation({
    summary: "Registra o token de push do aparelho",
    description:
      "Cria ou renova o aparelho. Se o token estava em outra conta, sai de lá: um aparelho " +
      "recebe avisos de uma conta só.",
  })
  @ZodResponse({ status: 200, type: DeviceDto })
  registerDevice(@CurrentUser() userId: string, @Body() body: RegisterDeviceDto): Promise<Device> {
    return this.notifications.registerDevice(userId, body);
  }

  @Delete("devices/:id")
  @HttpCode(204)
  @ApiOperation({ summary: "Remove o aparelho (ex.: no logout)" })
  removeDevice(@CurrentUser() userId: string, @Param() params: DeviceIdParamDto): Promise<void> {
    return this.notifications.removeDevice(userId, params.id);
  }

  @Get("notification-settings")
  @ApiOperation({ summary: "Preferências de aviso (criadas com os padrões na primeira leitura)" })
  @ZodResponse({ type: NotificationSettingsDto })
  getSettings(@CurrentUser() userId: string): Promise<NotificationSettingsResponse> {
    return this.notifications.getSettings(userId);
  }

  @Patch("notification-settings")
  @ApiOperation({ summary: "Atualiza as preferências de aviso" })
  @ZodResponse({ type: NotificationSettingsDto })
  updateSettings(
    @CurrentUser() userId: string,
    @Body() body: UpdateNotificationSettingsDto,
  ): Promise<NotificationSettingsResponse> {
    return this.notifications.updateSettings(userId, body);
  }
}
