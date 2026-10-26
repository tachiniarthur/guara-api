import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { ownerPolicies, timestamps, userIdColumn } from "./_shared";

/** Aparelhos do usuário com token do Expo Push. */
export const userDevices = pgTable(
  "user_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    expoPushToken: text("expo_push_token").notNull(),
    platform: text("platform").notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true, mode: "date" }),
    ...timestamps,
  },
  (t) => [
    unique("user_devices_user_id_expo_push_token_key").on(t.userId, t.expoPushToken),
    check("user_devices_platform_check", sql`${t.platform} in ('ios', 'android', 'web')`),
    ...ownerPolicies("user_devices", t.userId),
  ],
).enableRLS();

/** Preferências de notificação (1:1 com o usuário). */
export const notificationSettings = pgTable(
  "notification_settings",
  {
    userId: userIdColumn().primaryKey(),
    pushEnabled: boolean("push_enabled").notNull().default(true),
    emailEnabled: boolean("email_enabled").notNull().default(true),
    budgetAlertsEnabled: boolean("budget_alerts_enabled").notNull().default(true),
    priceAlertsEnabled: boolean("price_alerts_enabled").notNull().default(true),
    unusualSpendingAlertsEnabled: boolean("unusual_spending_alerts_enabled")
      .notNull()
      .default(true),
    ...timestamps,
  },
  (t) => ownerPolicies("notification_settings", t.userId),
).enableRLS();

export type UserDevice = typeof userDevices.$inferSelect;
export type NotificationSettings = typeof notificationSettings.$inferSelect;

/**
 * Inbox do usuário. O texto é gravado já renderizado (pt-BR). `dedupe_key` torna o `notify()`
 * idempotente: a mesma chave para o mesmo usuário não cria uma segunda notificação.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userIdColumn(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at", { withTimezone: true, mode: "date" }),
    ...timestamps,
  },
  (t) => [
    unique("notifications_user_id_dedupe_key_key").on(t.userId, t.dedupeKey),
    index("notifications_user_id_created_at_id_idx").on(t.userId, t.createdAt.desc(), t.id.desc()),
    index("notifications_unread_idx")
      .on(t.userId)
      .where(sql`${t.readAt} is null`),
    check(
      "notifications_type_check",
      sql`${t.type} in ('price_alert_triggered', 'test', 'budget_threshold_reached', 'budget_exceeded', 'unusual_transaction', 'report_ready', 'consent_expiring', 'consent_expired')`,
    ),
    ...ownerPolicies("notifications", t.userId),
  ],
).enableRLS();

/**
 * Entrega de uma notificação por canal (uma linha por canal). Escrita só pelo worker;
 * a API só lê. `provider_ref` guarda os tickets do Expo (`[{ deviceId, ticketId }]`)
 * ou o id do e-mail no Resend.
 */
export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    notificationId: uuid("notification_id")
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    userId: userIdColumn(),
    channel: text("channel").notNull(),
    status: text("status").notNull().default("pending"),
    skipReason: text("skip_reason"),
    providerRef: jsonb("provider_ref").$type<unknown>(),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true, mode: "date" }),
    receiptsCheckedAt: timestamp("receipts_checked_at", { withTimezone: true, mode: "date" }),
    ...timestamps,
  },
  (t) => [
    unique("notification_deliveries_notification_id_channel_key").on(t.notificationId, t.channel),
    index("notification_deliveries_user_id_idx").on(t.userId),
    check("notification_deliveries_channel_check", sql`${t.channel} in ('push', 'email')`),
    check(
      "notification_deliveries_status_check",
      sql`${t.status} in ('pending', 'sent', 'failed', 'skipped')`,
    ),
    ...ownerPolicies("notification_deliveries", t.userId),
  ],
).enableRLS();

export type NotificationRow = typeof notifications.$inferSelect;
export type NotificationDeliveryRow = typeof notificationDeliveries.$inferSelect;
