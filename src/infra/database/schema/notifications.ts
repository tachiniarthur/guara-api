import { sql } from "drizzle-orm";
import { boolean, check, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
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
    ...timestamps,
  },
  (t) => ownerPolicies("notification_settings", t.userId),
).enableRLS();

export type UserDevice = typeof userDevices.$inferSelect;
export type NotificationSettings = typeof notificationSettings.$inferSelect;
