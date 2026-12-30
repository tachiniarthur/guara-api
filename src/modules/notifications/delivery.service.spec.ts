import type { Queue } from "bullmq";
import type { ServiceDatabase } from "@/infra/database";
import type { CheckPushReceiptsJobData } from "@/infra/queue";
import { type PushTicket, UpstreamError } from "@/integrations";
import type { DeliveryRow, NotificationRow } from "./delivery.repository";
import {
  DeliveryService,
  NotificationNotVisibleError,
  RECEIPTS_DELAY_MS,
} from "./delivery.service";
import type { NotificationsRepository } from "./notifications.repository";

const NOW = new Date("2026-10-20T14:00:00Z");

const notification: NotificationRow = {
  id: "n1",
  userId: "u1",
  type: "price_alert_triggered",
  title: "PETR4 chegou ao seu preço de compra",
  body: "corpo",
  data: {
    alertId: "a1",
    symbol: "PETR4",
    direction: "buy",
    targetPriceCents: 2900,
    priceCents: 2850,
  },
  dedupeKey: null,
  readAt: null,
  createdAt: NOW,
  updatedAt: NOW,
};

const device = (id: string) => ({
  id,
  userId: "u1",
  expoPushToken: `ExponentPushToken[${id}]`,
  platform: "ios",
  lastSeenAt: null,
  createdAt: NOW,
  updatedAt: NOW,
});

function setup(options: {
  settings?: Partial<Record<"pushEnabled" | "emailEnabled" | "priceAlertsEnabled", boolean>>;
  devices?: ReturnType<typeof device>[];
  tickets?: PushTicket[];
  emailConfigured?: boolean;
  notification?: NotificationRow | null;
}) {
  const deliveries = new Map<string, DeliveryRow>();
  const repository = {
    findNotification: jest.fn(() =>
      Promise.resolve(options.notification === undefined ? notification : options.notification),
    ),
    findSettings: jest.fn(() =>
      Promise.resolve(
        options.settings
          ? {
              userId: "u1",
              pushEnabled: true,
              emailEnabled: true,
              budgetAlertsEnabled: true,
              priceAlertsEnabled: true,
              unusualSpendingAlertsEnabled: true,
              createdAt: NOW,
              updatedAt: NOW,
              ...options.settings,
            }
          : null,
      ),
    ),
    listDevices: jest.fn(() => Promise.resolve(options.devices ?? [device("d1")])),
    deleteDevices: jest.fn((_db: unknown, _userId: string, ids: string[]) =>
      Promise.resolve(ids.length),
    ),
    findUserEmail: jest.fn(() => Promise.resolve("ana@example.com")),
    ensureDelivery: jest.fn((_db: unknown, n: NotificationRow, channel: string) => {
      const key = `${n.id}:${channel}`;
      if (!deliveries.has(key)) {
        deliveries.set(key, {
          id: `del-${channel}`,
          notificationId: n.id,
          userId: n.userId,
          channel,
          status: "pending",
          skipReason: null,
          providerRef: null,
          error: null,
          attempts: 0,
          sentAt: null,
          receiptsCheckedAt: null,
          createdAt: NOW,
          updatedAt: NOW,
        });
      }
      return Promise.resolve({ ...deliveries.get(key)! });
    }),
    findDelivery: jest.fn((_db: unknown, id: string) =>
      Promise.resolve([...deliveries.values()].find((d) => d.id === id) ?? null),
    ),
    updateDelivery: jest.fn(
      (_db: unknown, id: string, patch: Partial<DeliveryRow> & { incrementAttempts?: boolean }) => {
        const row = [...deliveries.values()].find((d) => d.id === id)!;
        const { incrementAttempts, ...values } = patch;
        Object.assign(row, values, incrementAttempts ? { attempts: row.attempts + 1 } : {});
        return Promise.resolve();
      },
    ),
  };
  const push = {
    send: jest.fn((messages: unknown[]) =>
      Promise.resolve(
        options.tickets ?? messages.map((_, i) => ({ status: "ok" as const, id: `t${i}` })),
      ),
    ),
    getReceipts: jest.fn(),
  };
  const email = {
    configured: options.emailConfigured ?? true,
    send: jest.fn(() => Promise.resolve({ id: "email-1" })),
  };
  const queue = { add: jest.fn(() => Promise.resolve()) };
  const service = new DeliveryService(
    { db: {} } as unknown as ServiceDatabase,
    repository,
    repository as unknown as NotificationsRepository,
    push,
    email,
    queue as unknown as Queue<CheckPushReceiptsJobData>,
  );
  return { service, repository, push, email, queue, deliveries };
}

describe("DeliveryService", () => {
  it("envia push e e-mail, guarda os tickets e agenda os recibos", async () => {
    const { service, push, email, queue, deliveries } = setup({});
    const result = await service.deliver("n1", false);

    expect(result).toEqual({
      status: "delivered",
      channels: {
        push: expect.objectContaining({ status: "sent" }),
        email: expect.objectContaining({ status: "sent" }),
      },
    });
    expect(push.send.mock.calls[0]![0]).toEqual([
      expect.objectContaining({
        to: "ExponentPushToken[d1]",
        title: notification.title,
        data: expect.objectContaining({
          notificationId: "n1",
          type: "price_alert_triggered",
          alertId: "a1",
        }),
      }),
    ]);
    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "ana@example.com",
        subject: "PETR4 chegou ao seu preço de compra",
        idempotencyKey: "notification-n1-email",
      }),
    );
    expect(deliveries.get("n1:push")).toMatchObject({
      status: "sent",
      attempts: 1,
      providerRef: [{ deviceId: "d1", ticketId: "t0" }],
    });
    expect(deliveries.get("n1:email")).toMatchObject({
      status: "sent",
      providerRef: { emailId: "email-1" },
    });
    expect(queue.add).toHaveBeenCalledWith(
      "check-push-receipts",
      { deliveryId: "del-push" },
      { delay: RECEIPTS_DELAY_MS, jobId: "receipts-del-push" },
    );
  });

  it("é idempotente: o que já foi entregue não sai de novo", async () => {
    const { service, push, email } = setup({});
    await service.deliver("n1", false);
    const second = await service.deliver("n1", false);
    expect(second).toEqual({
      status: "delivered",
      channels: { push: { status: "already_done" }, email: { status: "already_done" } },
    });
    expect(push.send).toHaveBeenCalledTimes(1);
    expect(email.send).toHaveBeenCalledTimes(1);
  });

  it("respeita as preferências (canal e categoria)", async () => {
    const pushOff = setup({ settings: { pushEnabled: false } });
    await expect(pushOff.service.deliver("n1", false)).resolves.toMatchObject({
      channels: { push: { status: "skipped", reason: "push_disabled" }, email: { status: "sent" } },
    });
    expect(pushOff.push.send).not.toHaveBeenCalled();

    const alertsOff = setup({ settings: { priceAlertsEnabled: false } });
    await expect(alertsOff.service.deliver("n1", false)).resolves.toMatchObject({
      channels: {
        push: { status: "skipped", reason: "category_disabled" },
        email: { status: "skipped", reason: "category_disabled" },
      },
    });
    expect(alertsOff.deliveries.get("n1:push")).toMatchObject({
      skipReason: "category_disabled",
      attempts: 0,
    });
  });

  it("sem aparelho ou sem e-mail configurado, pula com o motivo", async () => {
    const { service } = setup({ devices: [], emailConfigured: false });
    await expect(service.deliver("n1", false)).resolves.toMatchObject({
      channels: {
        push: { status: "skipped", reason: "no_devices" },
        email: { status: "skipped", reason: "email_not_configured" },
      },
    });
  });

  it("remove o aparelho com DeviceNotRegistered e entrega nos outros", async () => {
    const { service, repository, deliveries } = setup({
      devices: [device("d1"), device("d2")],
      tickets: [
        { status: "error", message: "x", details: { error: "DeviceNotRegistered" } },
        { status: "ok", id: "t2" },
      ],
    });
    await service.deliver("n1", false);
    expect(repository.deleteDevices).toHaveBeenCalledWith({}, "u1", ["d1"]);
    expect(deliveries.get("n1:push")).toMatchObject({
      status: "sent",
      providerRef: [{ deviceId: "d2", ticketId: "t2" }],
    });
  });

  it("todos os tickets com erro: push falha com os códigos, sem agendar recibos", async () => {
    const { service, queue, deliveries } = setup({
      tickets: [{ status: "error", message: "x", details: { error: "DeviceNotRegistered" } }],
    });
    await service.deliver("n1", false);
    expect(deliveries.get("n1:push")).toMatchObject({
      status: "failed",
      error: "DeviceNotRegistered",
    });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("falha temporária sobe para retentativa; na última vira failed", async () => {
    const { service, push, deliveries } = setup({});
    push.send.mockRejectedValueOnce(new UpstreamError("expo-push", "unavailable", 503, "HTTP 503"));
    await expect(service.deliver("n1", false)).rejects.toMatchObject({ kind: "unavailable" });
    expect(deliveries.get("n1:push")).toMatchObject({
      status: "pending",
      attempts: 1,
      error: "expo-push: unavailable",
    });

    push.send.mockRejectedValueOnce(
      new UpstreamError("expo-push", "rate_limited", 429, "HTTP 429"),
    );
    await service.deliver("n1", true);
    expect(deliveries.get("n1:push")).toMatchObject({ status: "failed", attempts: 2 });
  });

  it("erro definitivo do provedor não tenta de novo", async () => {
    const { service, email, deliveries } = setup({});
    email.send.mockRejectedValueOnce(
      new UpstreamError("resend", "auth", 403, "HTTP 403", "validation_error"),
    );
    await service.deliver("n1", false);
    expect(deliveries.get("n1:email")).toMatchObject({
      status: "failed",
      error: "resend: validation_error",
    });
  });

  it("notificação ainda não visível: tenta de novo; na última tentativa desiste", async () => {
    const { service } = setup({ notification: null });
    await expect(service.deliver("n1", false)).rejects.toBeInstanceOf(NotificationNotVisibleError);
    await expect(service.deliver("n1", true)).resolves.toEqual({ status: "missing" });
  });

  it("recibos: remove DeviceNotRegistered e anota os outros erros", async () => {
    const { service, push, repository, deliveries } = setup({
      devices: [device("d1"), device("d2")],
    });
    await service.deliver("n1", false);
    push.getReceipts.mockResolvedValueOnce({
      t0: { status: "error", message: "x", details: { error: "DeviceNotRegistered" } },
      t1: { status: "error", message: "y", details: { error: "MessageTooBig" } },
    });
    await expect(service.checkReceipts("del-push")).resolves.toEqual({
      checked: 2,
      removedDevices: 1,
    });
    expect(repository.deleteDevices).toHaveBeenLastCalledWith({}, "u1", ["d1"]);
    expect(deliveries.get("n1:push")).toMatchObject({ error: "recibos: MessageTooBig" });
    expect(deliveries.get("n1:push")!.receiptsCheckedAt).toBeInstanceOf(Date);
  });
});
