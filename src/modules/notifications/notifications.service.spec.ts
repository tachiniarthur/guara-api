import { AppException } from "@/common/errors";
import type { Database, Tx } from "@/infra/database";
import type { DeviceRow, NotificationSettingsRow } from "./notifications.repository";
import { NotificationsService } from "./notifications.service";

const USER_ID = "8f9b6c1e-2d3a-4b5c-9d8e-7f6a5b4c3d2e";
const TX = { fake: "tx" } as unknown as Tx;
const NOW = new Date("2026-10-20T12:00:00.000Z");

function device(overrides: Partial<DeviceRow> = {}): DeviceRow {
  return {
    id: "0b6f5a0e-8f4c-4b1a-9a57-3f1c2d4e5f60",
    userId: USER_ID,
    expoPushToken: "ExponentPushToken[abc]",
    platform: "ios",
    lastSeenAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function settings(overrides: Partial<NotificationSettingsRow> = {}): NotificationSettingsRow {
  return {
    userId: USER_ID,
    pushEnabled: true,
    emailEnabled: true,
    budgetAlertsEnabled: true,
    priceAlertsEnabled: true,
    unusualSpendingAlertsEnabled: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function setup() {
  const calls: string[] = [];
  const database = {
    withUser: jest.fn((_userId: string, fn: (tx: Tx) => Promise<unknown>) => fn(TX)),
  };
  const repository = {
    listDevices: jest.fn().mockResolvedValue([]),
    upsertDevice: jest.fn(() => {
      calls.push("upsert");
      return Promise.resolve(device());
    }),
    claimPushToken: jest.fn(() => {
      calls.push("claim");
      return Promise.resolve(1);
    }),
    deleteDevice: jest.fn().mockResolvedValue(true),
    findSettings: jest.fn(),
    createSettingsIfMissing: jest.fn().mockResolvedValue(undefined),
    deleteOldestDevices: jest.fn(() => Promise.resolve()),
    updateSettings: jest.fn(),
  };
  const service = new NotificationsService(database as unknown as Database, repository);
  return { service, repository, calls };
}

describe("NotificationsService", () => {
  it("tira o token de outras contas antes de gravar, na mesma transação", async () => {
    const { service, repository, calls } = setup();
    const result = await service.registerDevice(USER_ID, {
      expoPushToken: "ExponentPushToken[abc]",
      platform: "ios",
    });

    expect(calls).toEqual(["claim", "upsert"]);
    expect(repository.claimPushToken).toHaveBeenCalledWith(TX, "ExponentPushToken[abc]");
    expect(result).not.toHaveProperty("expoPushToken");
  });

  it("remover aparelho inexistente é NOT_FOUND", async () => {
    const { service, repository } = setup();
    repository.deleteDevice.mockResolvedValue(false);
    await expect(service.removeDevice(USER_ID, "x")).rejects.toBeInstanceOf(AppException);
  });

  it("cria as preferências com os padrões na primeira leitura", async () => {
    const { service, repository } = setup();
    repository.findSettings.mockResolvedValueOnce(null).mockResolvedValueOnce(settings());

    const result = await service.getSettings(USER_ID);

    expect(repository.createSettingsIfMissing).toHaveBeenCalledWith(TX, USER_ID);
    expect(result).toEqual({
      pushEnabled: true,
      emailEnabled: true,
      budgetAlertsEnabled: true,
      priceAlertsEnabled: true,
      unusualSpendingAlertsEnabled: true,
      updatedAt: NOW.toISOString(),
    });
  });

  it("o PATCH repassa só os campos enviados", async () => {
    const { service, repository } = setup();
    repository.findSettings.mockResolvedValue(settings());
    repository.updateSettings.mockResolvedValue(settings({ emailEnabled: false }));

    await service.updateSettings(USER_ID, { emailEnabled: false });

    expect(repository.updateSettings).toHaveBeenCalledWith(TX, USER_ID, { emailEnabled: false });
  });
});
