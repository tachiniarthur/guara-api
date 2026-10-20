import { z } from "zod";

export const DEVICE_PLATFORMS = ["ios", "android", "web"] as const;
export const devicePlatformSchema = z.enum(DEVICE_PLATFORMS);

/** Token do Expo Push: `ExponentPushToken[...]` (ou o formato novo `ExpoPushToken[...]`). */
export const expoPushTokenSchema = z
  .string()
  .trim()
  .max(255)
  .regex(/^Expo(nent)?PushToken\[[^\]\s]+\]$/, { message: "token do Expo Push inválido" });

/** Body de `POST /v1/me/devices`: registra o aparelho ou renova o que já existe. */
export const registerDeviceRequestSchema = z.strictObject({
  expoPushToken: expoPushTokenSchema,
  platform: devicePlatformSchema,
});
export type RegisterDeviceRequest = z.output<typeof registerDeviceRequestSchema>;

/** Aparelho do usuário. O token não volta na resposta: o front já o conhece. */
export const deviceSchema = z.object({
  id: z.uuid(),
  platform: devicePlatformSchema,
  lastSeenAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Device = z.output<typeof deviceSchema>;

export const deviceListResponseSchema = z.object({ data: z.array(deviceSchema) });
export type DeviceListResponse = z.output<typeof deviceListResponseSchema>;

export const deviceIdParamSchema = z.object({ id: z.uuid() });

/** Preferências de aviso. Todas começam ligadas. */
export const notificationSettingsSchema = z.object({
  pushEnabled: z.boolean(),
  emailEnabled: z.boolean(),
  budgetAlertsEnabled: z.boolean(),
  priceAlertsEnabled: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export type NotificationSettingsResponse = z.output<typeof notificationSettingsSchema>;

/** Body de `PATCH /v1/me/notification-settings`. Ausente mantém o valor atual. */
export const updateNotificationSettingsRequestSchema = z
  .strictObject({
    pushEnabled: z.boolean().optional(),
    emailEnabled: z.boolean().optional(),
    budgetAlertsEnabled: z.boolean().optional(),
    priceAlertsEnabled: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "envie ao menos um campo" });
export type UpdateNotificationSettingsRequest = z.output<
  typeof updateNotificationSettingsRequestSchema
>;
