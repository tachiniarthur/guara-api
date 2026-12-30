import { Injectable } from "@nestjs/common";
import { AppException } from "@/common/errors";
import { Database, type Tx } from "@/infra/database";
import type {
  Device,
  DeviceListResponse,
  NotificationSettingsResponse,
  RegisterDeviceRequest,
  UpdateNotificationSettingsRequest,
} from "@/shared/schemas";
import {
  type DeviceRow,
  NotificationsRepository,
  type NotificationSettingsRow,
} from "./notifications.repository";

/** Cada aviso vira um envio por aparelho: os que não aparecem há mais tempo saem. PROVISÓRIO. */
export const MAX_DEVICES_PER_USER = 20;

/** Aparelhos e preferências de aviso. Único export do módulo. */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly database: Database,
    private readonly repository: NotificationsRepository,
  ) {}

  listDevices(userId: string): Promise<DeviceListResponse> {
    return this.database.withUser(userId, async (tx) => ({
      data: (await this.repository.listDevices(tx, userId)).map(toDevice),
    }));
  }

  /**
   * Registra o aparelho. Se o mesmo token estava em outra conta (troca de conta no aparelho),
   * ele sai de lá na mesma transação, para os avisos de uma conta não chegarem na outra.
   */
  registerDevice(userId: string, input: RegisterDeviceRequest): Promise<Device> {
    return this.database.withUser(userId, async (tx) => {
      await this.repository.claimPushToken(tx, input.expoPushToken);
      const device = await this.repository.upsertDevice(tx, userId, input);
      await this.repository.deleteOldestDevices(tx, userId, MAX_DEVICES_PER_USER);
      return toDevice(device);
    });
  }

  removeDevice(userId: string, deviceId: string): Promise<void> {
    return this.database.withUser(userId, async (tx) => {
      const removed = await this.repository.deleteDevice(tx, userId, deviceId);
      if (!removed) throw AppException.notFound("Aparelho não encontrado.");
    });
  }

  getSettings(userId: string): Promise<NotificationSettingsResponse> {
    return this.database.withUser(userId, async (tx) =>
      toSettings(await this.ensureSettings(tx, userId)),
    );
  }

  updateSettings(
    userId: string,
    input: UpdateNotificationSettingsRequest,
  ): Promise<NotificationSettingsResponse> {
    return this.database.withUser(userId, async (tx) => {
      await this.ensureSettings(tx, userId);
      const updated = await this.repository.updateSettings(tx, userId, input);
      if (!updated) throw AppException.notFound();
      return toSettings(updated);
    });
  }

  private async ensureSettings(tx: Tx, userId: string): Promise<NotificationSettingsRow> {
    const existing = await this.repository.findSettings(tx, userId);
    if (existing) return existing;
    await this.repository.createSettingsIfMissing(tx, userId);
    const created = await this.repository.findSettings(tx, userId);
    if (!created) throw AppException.notFound();
    return created;
  }
}

function toDevice(row: DeviceRow): Device {
  return {
    id: row.id,
    platform: row.platform as Device["platform"],
    lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toSettings(row: NotificationSettingsRow): NotificationSettingsResponse {
  return {
    pushEnabled: row.pushEnabled,
    emailEnabled: row.emailEnabled,
    budgetAlertsEnabled: row.budgetAlertsEnabled,
    priceAlertsEnabled: row.priceAlertsEnabled,
    unusualSpendingAlertsEnabled: row.unusualSpendingAlertsEnabled,
    updatedAt: row.updatedAt.toISOString(),
  };
}
