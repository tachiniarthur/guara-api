import { Injectable } from "@nestjs/common";
import { and, asc, desc, eq, notInArray, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";

const { userDevices, notificationSettings } = schema;

export type DeviceRow = typeof userDevices.$inferSelect;
export type NotificationSettingsRow = typeof notificationSettings.$inferSelect;
export interface NotificationSettingsPatch {
  pushEnabled?: boolean;
  emailEnabled?: boolean;
  budgetAlertsEnabled?: boolean;
  priceAlertsEnabled?: boolean;
  unusualSpendingAlertsEnabled?: boolean;
}

/**
 * SQL de aparelhos e preferências. Todo método recebe o executor (o do `withUser()` ou, no worker,
 * o da conexão de serviço, sem RLS) e filtra por `userId` explicitamente.
 */
@Injectable()
export class NotificationsRepository {
  listDevices(db: DbExecutor, userId: string): Promise<DeviceRow[]> {
    return db
      .select()
      .from(userDevices)
      .where(eq(userDevices.userId, userId))
      .orderBy(asc(userDevices.createdAt), asc(userDevices.id));
  }

  /** Cria o aparelho ou, se o token já é deste usuário, renova plataforma e `last_seen_at`. */
  async upsertDevice(
    db: DbExecutor,
    userId: string,
    device: { expoPushToken: string; platform: string },
  ): Promise<DeviceRow> {
    const now = new Date();
    const [row] = await db
      .insert(userDevices)
      .values({ userId, ...device, lastSeenAt: now })
      .onConflictDoUpdate({
        target: [userDevices.userId, userDevices.expoPushToken],
        set: { platform: device.platform, lastSeenAt: now },
      })
      .returning();
    return row!;
  }

  /** Apaga os aparelhos além dos `keep` usados por último. */
  async deleteOldestDevices(db: DbExecutor, userId: string, keep: number): Promise<void> {
    const recent = db
      .select({ id: userDevices.id })
      .from(userDevices)
      .where(eq(userDevices.userId, userId))
      .orderBy(sql`${userDevices.lastSeenAt} desc nulls last`, desc(userDevices.createdAt))
      .limit(keep);
    await db
      .delete(userDevices)
      .where(and(eq(userDevices.userId, userId), notInArray(userDevices.id, recent)));
  }

  /**
   * Tira o token das outras contas (um aparelho recebe avisos de uma conta só). A função é
   * `security definer` porque o RLS não deixa ver linhas de outros usuários; ela usa o
   * `auth.uid()` da sessão e apaga só as linhas com este token exato.
   */
  async claimPushToken(db: DbExecutor, expoPushToken: string): Promise<number> {
    const [row] = await db.execute<{ released: number }>(
      sql`select public.claim_push_token(${expoPushToken}) as released`,
    );
    return row?.released ?? 0;
  }

  async deleteDevice(db: DbExecutor, userId: string, deviceId: string): Promise<boolean> {
    const rows = await db
      .delete(userDevices)
      .where(and(eq(userDevices.userId, userId), eq(userDevices.id, deviceId)))
      .returning({ id: userDevices.id });
    return rows.length > 0;
  }

  async findSettings(db: DbExecutor, userId: string): Promise<NotificationSettingsRow | null> {
    const [row] = await db
      .select()
      .from(notificationSettings)
      .where(eq(notificationSettings.userId, userId))
      .limit(1);
    return row ?? null;
  }

  /** Cria as preferências com os padrões, se ainda não existirem (seguro em concorrência). */
  async createSettingsIfMissing(db: DbExecutor, userId: string): Promise<void> {
    await db
      .insert(notificationSettings)
      .values({ userId })
      .onConflictDoNothing({ target: notificationSettings.userId });
  }

  async updateSettings(
    db: DbExecutor,
    userId: string,
    patch: NotificationSettingsPatch,
  ): Promise<NotificationSettingsRow | null> {
    const [row] = await db
      .update(notificationSettings)
      .set(patch)
      .where(eq(notificationSettings.userId, userId))
      .returning();
    return row ?? null;
  }
}
