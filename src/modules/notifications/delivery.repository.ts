import { Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { type DbExecutor, schema } from "@/infra/database";
import type { NotificationChannel } from "@/shared/notifications";

const { notifications, notificationDeliveries, userDevices, notificationSettings } = schema;

export type DeliveryRow = typeof notificationDeliveries.$inferSelect;
export type NotificationRow = typeof notifications.$inferSelect;
export type DeviceRow = typeof userDevices.$inferSelect;
export type SettingsRow = typeof notificationSettings.$inferSelect;

/** Ticket do Expo guardado na entrega de push, para consultar o recibo depois. */
export interface PushTicketRef {
  deviceId: string;
  ticketId: string;
}

/**
 * SQL das entregas, só no worker (conexão de serviço, sem RLS): todo método filtra por
 * `user_id` ou pela chave da linha na mão.
 */
@Injectable()
export class DeliveryRepository {
  async findNotification(db: DbExecutor, id: string): Promise<NotificationRow | null> {
    const [row] = await db.select().from(notifications).where(eq(notifications.id, id)).limit(1);
    return row ?? null;
  }

  async findSettings(db: DbExecutor, userId: string): Promise<SettingsRow | null> {
    const [row] = await db
      .select()
      .from(notificationSettings)
      .where(eq(notificationSettings.userId, userId))
      .limit(1);
    return row ?? null;
  }

  listDevices(db: DbExecutor, userId: string): Promise<DeviceRow[]> {
    return db
      .select()
      .from(userDevices)
      .where(eq(userDevices.userId, userId))
      .orderBy(asc(userDevices.createdAt), asc(userDevices.id));
  }

  /** Remove aparelhos cujo token a Expo diz não existir mais (`DeviceNotRegistered`). */
  async deleteDevices(db: DbExecutor, userId: string, deviceIds: string[]): Promise<number> {
    if (deviceIds.length === 0) return 0;
    const rows = await db
      .delete(userDevices)
      .where(and(eq(userDevices.userId, userId), inArray(userDevices.id, deviceIds)))
      .returning({ id: userDevices.id });
    return rows.length;
  }

  /** E-mail da conta em `auth.users` (só a conexão de serviço enxerga). */
  async findUserEmail(db: DbExecutor, userId: string): Promise<string | null> {
    const [row] = await db.execute<{ email: string | null }>(
      sql`select email from auth.users where id = ${userId}`,
    );
    return row?.email ?? null;
  }

  /** A entrega do canal, criada como `pending` se ainda não existe. */
  async ensureDelivery(
    db: DbExecutor,
    notification: NotificationRow,
    channel: NotificationChannel,
  ): Promise<DeliveryRow> {
    await db
      .insert(notificationDeliveries)
      .values({ notificationId: notification.id, userId: notification.userId, channel })
      .onConflictDoNothing({
        target: [notificationDeliveries.notificationId, notificationDeliveries.channel],
      });
    const [row] = await db
      .select()
      .from(notificationDeliveries)
      .where(
        and(
          eq(notificationDeliveries.notificationId, notification.id),
          eq(notificationDeliveries.channel, channel),
        ),
      )
      .limit(1);
    return row!;
  }

  async findDelivery(db: DbExecutor, id: string): Promise<DeliveryRow | null> {
    const [row] = await db
      .select()
      .from(notificationDeliveries)
      .where(eq(notificationDeliveries.id, id))
      .limit(1);
    return row ?? null;
  }

  async updateDelivery(
    db: DbExecutor,
    id: string,
    patch: Partial<
      Pick<
        DeliveryRow,
        "status" | "skipReason" | "providerRef" | "error" | "sentAt" | "receiptsCheckedAt"
      >
    > & { incrementAttempts?: boolean },
  ): Promise<void> {
    const { incrementAttempts, ...values } = patch;
    await db
      .update(notificationDeliveries)
      .set({
        ...values,
        ...(incrementAttempts ? { attempts: sql`${notificationDeliveries.attempts} + 1` } : {}),
      })
      .where(eq(notificationDeliveries.id, id));
  }
}
