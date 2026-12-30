import { monthKeyInSaoPaulo } from "@/shared/dates";
import { countLabel, monthName, relativeInstantLabel } from "@/shared/format";
import { NOTIFICATION_TYPES, type NotificationType } from "@/shared/notifications";
import type {
  LabeledValue,
  Notification,
  NotificationItem,
  NotificationSettingsResponse,
  NotificationTopic,
  NotificationsScreenResponse,
} from "@/shared/schemas";

const TOPIC_LABELS: Record<NotificationTopic, string> = {
  spending: "Gastos",
  investments: "Investimentos",
  account: "Conta",
};

const TOPIC_OF_TYPE: Record<NotificationType, NotificationTopic> = {
  budget_threshold_reached: "spending",
  budget_exceeded: "spending",
  unusual_transaction: "spending",
  price_alert_triggered: "investments",
  report_ready: "account",
  consent_expiring: "account",
  consent_expired: "account",
  test: "account",
};

/** Os tipos de aviso de um assunto. */
export function notificationTypesOf(topic: NotificationTopic): NotificationType[] {
  return NOTIFICATION_TYPES.filter((type) => TOPIC_OF_TYPE[type] === topic);
}

type Target = NonNullable<NotificationItem["target"]>;

/** O que cada aviso abre, e em qual campo de `data` está o id. */
const TARGETS: Partial<Record<NotificationType, Omit<Target, "id"> & { idField: string | null }>> =
  {
    unusual_transaction: { kind: "transaction", label: "Revisar", idField: "transactionId" },
    budget_threshold_reached: { kind: "budget", label: "Ver", idField: "budgetId" },
    budget_exceeded: { kind: "budget", label: "Ver", idField: "budgetId" },
    price_alert_triggered: { kind: "price_alert", label: "Ver", idField: "alertId" },
    report_ready: { kind: "report_export", label: "Baixar", idField: "exportId" },
    consent_expiring: { kind: "banks", label: "Ver", idField: null },
    consent_expired: { kind: "banks", label: "Ver", idField: null },
  };

export function toNotificationItem(notification: Notification, now: Date): NotificationItem {
  const topic = TOPIC_LABELS[TOPIC_OF_TYPE[notification.type]];
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    text: notification.body,
    meta: `Lobo Guará · ${topic} · ${relativeInstantLabel(notification.createdAt, now)}`,
    isUnread: notification.readAt === null,
    target: toTarget(notification),
  };
}

function toTarget({ type, data }: Notification): NotificationItem["target"] {
  const target = TARGETS[type];
  if (!target) return null;
  const { kind, label, idField } = target;
  if (idField === null) return { kind, label, id: null };
  const id = data[idField];
  return typeof id === "string" ? { kind, label, id } : null;
}

interface SummarySources {
  unreadCount: number;
  settings: NotificationSettingsResponse;
  monthCounts: Partial<Record<NotificationType, number>>;
}

/** Linhas de "Neste mês": o que conta em cada uma. */
const MONTH_GROUPS: { label: string; types: NotificationType[] }[] = [
  { label: "Tetos de gasto", types: ["budget_threshold_reached", "budget_exceeded"] },
  { label: "Alertas de preço", types: ["price_alert_triggered"] },
  { label: "Compras fora do padrão", types: ["unusual_transaction"] },
  { label: "Bancos", types: ["consent_expiring", "consent_expired"] },
  { label: "Relatórios", types: ["report_ready"] },
];

export function toNotificationsScreen(
  sources: SummarySources,
  now: Date,
): NotificationsScreenResponse {
  const { unreadCount, settings, monthCounts } = sources;
  return {
    unreadCount,
    unreadLabel: unreadCount === 0 ? "Nenhuma nova" : countLabel(unreadCount, "nova", "novas"),
    channels: toChannels(settings),
    month: {
      subtitle: `Avisos enviados em ${monthName(monthKeyInSaoPaulo(now))}`,
      items: MONTH_GROUPS.map(({ label, types }) => ({
        label,
        count: types.reduce((total, type) => total + (monthCounts[type] ?? 0), 0),
      }))
        .filter(({ count }) => count > 0)
        .map(({ label, count }) => ({ label, value: countLabel(count, "aviso", "avisos") })),
    },
  };
}

function toChannels(settings: NotificationSettingsResponse): LabeledValue[] {
  const channels = channelsLabel(settings);
  const valueOf = (isEnabled: boolean) => (isEnabled ? channels : "Desligado");
  return [
    { label: "Tetos de gasto", value: valueOf(settings.budgetAlertsEnabled) },
    { label: "Alertas de preço", value: valueOf(settings.priceAlertsEnabled) },
    { label: "Compras fora do padrão", value: valueOf(settings.unusualSpendingAlertsEnabled) },
  ];
}

function channelsLabel({ pushEnabled, emailEnabled }: NotificationSettingsResponse): string {
  if (pushEnabled && emailEnabled) return "Celular e e-mail";
  if (pushEnabled) return "Celular";
  return emailEnabled ? "E-mail" : "Desligado";
}
