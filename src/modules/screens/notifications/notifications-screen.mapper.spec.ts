import type { Notification, NotificationSettingsResponse } from "@/shared/schemas";
import {
  notificationTypesOf,
  toNotificationItem,
  toNotificationsScreen,
} from "./notifications-screen.mapper";

const NOW = new Date("2026-09-23T15:00:00Z");
const TRANSACTION_ID = "22222222-2222-4222-8222-222222222222";

const notification: Notification = {
  id: "11111111-1111-4111-8111-111111111111",
  type: "unusual_transaction",
  title: "Compra fora do padrão",
  body: "Foi você?",
  data: { transactionId: TRANSACTION_ID },
  readAt: null,
  createdAt: "2026-09-23T05:15:00.000Z",
};

const settings: NotificationSettingsResponse = {
  pushEnabled: true,
  emailEnabled: true,
  budgetAlertsEnabled: true,
  priceAlertsEnabled: true,
  unusualSpendingAlertsEnabled: true,
  updatedAt: "2026-09-01T00:00:00.000Z",
};

describe("toNotificationItem", () => {
  it("diz o assunto, a hora e o que o aviso abre", () => {
    expect(toNotificationItem(notification, NOW)).toMatchObject({
      meta: "Lobo Guará · Gastos · Hoje, 02:15",
      isUnread: true,
      target: { kind: "transaction", id: TRANSACTION_ID, label: "Revisar" },
    });
  });

  it("sem o id nos dados, não há o que abrir; bancos abrem sem id", () => {
    expect(toNotificationItem({ ...notification, data: {} }, NOW).target).toBeNull();
    expect(
      toNotificationItem({ ...notification, type: "consent_expired", data: {} }, NOW).target,
    ).toEqual({ kind: "banks", id: null, label: "Ver" });
  });
});

describe("toNotificationsScreen", () => {
  it("canais ligados e os avisos do mês por grupo", () => {
    const screen = toNotificationsScreen(
      {
        unreadCount: 1,
        settings: { ...settings, emailEnabled: false, priceAlertsEnabled: false },
        monthCounts: { budget_exceeded: 1, budget_threshold_reached: 2, unusual_transaction: 1 },
      },
      NOW,
    );
    expect(screen.unreadLabel).toBe("1 nova");
    expect(screen.channels.map((channel) => channel.value)).toEqual([
      "Celular",
      "Desligado",
      "Celular",
    ]);
    expect(screen.month).toEqual({
      subtitle: "Avisos enviados em setembro",
      items: [
        { label: "Tetos de gasto", value: "3 avisos" },
        { label: "Compras fora do padrão", value: "1 aviso" },
      ],
    });
  });

  it("com os dois canais desligados, nada chega", () => {
    const off = { ...settings, pushEnabled: false, emailEnabled: false };
    const { channels } = toNotificationsScreen(
      { unreadCount: 0, settings: off, monthCounts: {} },
      NOW,
    );
    expect(new Set(channels.map((channel) => channel.value))).toEqual(new Set(["Desligado"]));
  });
});

it("cada tipo de aviso está em um assunto só", () => {
  const topics = (["spending", "investments", "account"] as const).map(notificationTypesOf);
  expect(topics.flat()).toHaveLength(new Set(topics.flat()).size);
  expect(topics[1]).toEqual(["price_alert_triggered"]);
});
