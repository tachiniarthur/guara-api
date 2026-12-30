import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { schema } from "@/infra/database";
import { dayKeyInSaoPaulo } from "@/shared/dates";
import {
  type NotificationData,
  type NotificationType,
  renderNotification,
} from "@/shared/notifications";
import { SEED_DEDUPE_PREFIX } from "./fresh";
import type { SeedContext, Seeder } from "./seeder";

const { bankConnections, notifications, priceAlerts } = schema;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Consentimentos que vencem dentro deste prazo ganham aviso. */
const CONSENT_NOTICE_DAYS = 31;

/**
 * Fecha a caixa de entrada das personas: avisos de alerta de preço que disparou e de
 * consentimento perto de vencer (os de compras fora do padrão vêm da detecção do
 * `BankingSeeder`, e os de tetos, do `BudgetsSeeder`), e deixa só os mais recentes por ler, como
 * numa conta em uso. Rode por último.
 */
export const PersonaNotificationsSeeder: Seeder = {
  name: "PersonaNotificationsSeeder",
  async run(ctx) {
    if (!ctx.persona) return ctx.log("sem persona: nada a fazer");
    await insertTriggeredAlertNotices(ctx);
    await insertConsentNotices(ctx);
    const { total, unread } = await markOlderAsRead(ctx);
    ctx.log(`${total} avisos na caixa de entrada, ${unread} por ler`);
  },
};

interface SeededNotice<T extends NotificationType> {
  type: T;
  data: NotificationData[T];
  key: string;
  createdAt: Date;
}

/** Grava direto na caixa de entrada, sem fila: aviso fictício não vira push nem e-mail. */
async function insertNotice<T extends NotificationType>(
  { db, userId }: SeedContext,
  { type, data, key, createdAt }: SeededNotice<T>,
): Promise<void> {
  const { title, body } = renderNotification(type, data);
  await db.insert(notifications).values({
    userId,
    type,
    title,
    body,
    data,
    dedupeKey: `${SEED_DEDUPE_PREFIX}${key}`,
    createdAt,
  });
}

async function insertTriggeredAlertNotices(ctx: SeedContext): Promise<void> {
  const { db, userId, now } = ctx;
  const triggered = await db
    .select()
    .from(priceAlerts)
    .where(and(eq(priceAlerts.userId, userId), eq(priceAlerts.status, "triggered")));
  for (const alert of triggered) {
    await insertNotice(ctx, {
      type: "price_alert_triggered",
      data: {
        alertId: alert.id,
        symbol: alert.symbol,
        direction: alert.direction as "buy" | "sell",
        targetPriceCents: alert.targetPriceCents,
        priceCents: alert.triggeredPriceCents ?? alert.targetPriceCents,
      },
      key: `price-alert:${alert.id}`,
      createdAt: alert.triggeredAt ?? now,
    });
  }
}

async function insertConsentNotices(ctx: SeedContext): Promise<void> {
  const { db, userId, now } = ctx;
  const expiring = await db
    .select()
    .from(bankConnections)
    .where(
      and(
        eq(bankConnections.userId, userId),
        lt(
          bankConnections.consentExpiresAt,
          new Date(now.getTime() + CONSENT_NOTICE_DAYS * DAY_MS),
        ),
      ),
    );
  for (const connection of expiring) {
    const expiresAt = connection.consentExpiresAt!;
    await insertNotice(ctx, {
      type: "consent_expiring",
      data: {
        connectionId: connection.id,
        institutionName: connection.institutionName,
        expiresOn: dayKeyInSaoPaulo(expiresAt),
        daysLeft: Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / DAY_MS)),
      },
      key: `consent:${connection.id}`,
      createdAt: new Date(now.getTime() - DAY_MS),
    });
  }
}

/** Tudo lido, menos os mais recentes. */
async function markOlderAsRead({
  db,
  userId,
  now,
  random,
}: SeedContext): Promise<{ total: number; unread: number }> {
  const all = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt), desc(notifications.id));
  const unread = random.int(1, 4);
  const read = all.slice(unread).map((row) => row.id);
  if (read.length > 0) {
    await db
      .update(notifications)
      .set({ readAt: new Date(now.getTime() - 2 * HOUR_MS) })
      .where(inArray(notifications.id, read));
  }
  return { total: all.length, unread: Math.min(unread, all.length) };
}
