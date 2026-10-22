import type { PlanLimitsService } from "@/common/plans";
import type { Database, Tx } from "@/infra/database";
import type { MarketService } from "@/modules/market/market.service";
import type { PriceAlertRow, PriceAlertsRepository } from "./price-alerts.repository";
import { PriceAlertsService } from "./price-alerts.service";

const NOW = new Date("2026-10-20T14:00:00Z");
const TX = {} as Tx;

const row = (overrides: Partial<PriceAlertRow> = {}): PriceAlertRow => ({
  id: "a1",
  userId: "u1",
  symbol: "PETR4",
  direction: "buy",
  targetPriceCents: 5000,
  status: "active",
  triggeredAt: null,
  triggeredPriceCents: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

function setup(
  options: { priceCents?: number | null; limit?: number | null; allowed?: boolean } = {},
) {
  const priceCents = options.priceCents === undefined ? 5800 : options.priceCents;
  const database = { withUser: jest.fn((_u: string, fn: (tx: Tx) => unknown) => fn(TX)) };
  const repository = {
    list: jest.fn(() => Promise.resolve([row()])),
    find: jest.fn(() => Promise.resolve(row() as PriceAlertRow | null)),
    lock: jest.fn(() => Promise.resolve(row())),
    countActive: jest.fn(() => Promise.resolve(2)),
    lockUserAlerts: jest.fn(() => Promise.resolve()),
    insert: jest.fn((_tx: unknown, _u: string, values: object) => Promise.resolve(row(values))),
    update: jest.fn((_tx: unknown, _u: string, _id: string, values: object) =>
      Promise.resolve(row(values)),
    ),
    remove: jest.fn(() => Promise.resolve(true)),
  };
  const market = {
    findAssets: jest.fn((_u: string, symbols: string[]) =>
      Promise.resolve(
        new Map(
          symbols
            .filter((s) => s !== "XPTO3")
            .map((s) => [s, { symbol: s, name: "PETROBRAS PN", assetType: "stock" }]),
        ),
      ),
    ),
    getQuotes: jest.fn((_u: string, symbols: string[]) =>
      Promise.resolve({
        marketOpen: true,
        data: symbols.map((symbol) => ({
          symbol,
          priceCents,
          quotedAt: priceCents === null ? null : "2026-10-20T13:55:00.000Z",
        })),
      }),
    ),
  };
  const plans = {
    check: jest.fn(() =>
      Promise.resolve({ allowed: options.allowed ?? true, limit: options.limit ?? null }),
    ),
  };
  const service = new PriceAlertsService(
    database as unknown as Database,
    repository as unknown as PriceAlertsRepository,
    market as unknown as MarketService,
    plans as unknown as PlanLimitsService,
  );
  return { service, repository };
}

describe("PriceAlertsService", () => {
  it("cria com preço atual e distância até o alvo", async () => {
    const { service, repository } = setup();
    await expect(
      service.create("u1", { symbol: "PETR4", direction: "buy", targetPriceCents: 5000 }, NOW),
    ).resolves.toMatchObject({
      assetName: "PETROBRAS PN",
      currentPriceCents: 5800,
      distanceCents: -800,
      distancePct: "-13.79",
      status: "active",
    });
    expect(repository.lockUserAlerts).not.toHaveBeenCalled();
  });

  it.each([
    ["buy", 5800, "já está igual ou abaixo do seu alvo de compra (R$ 58,00)"],
    ["buy", 6000, "já está igual ou abaixo do seu alvo de compra (R$ 60,00)"],
    ["sell", 5800, "já está igual ou acima do seu alvo de venda (R$ 58,00)"],
    ["sell", 5000, "já está igual ou acima do seu alvo de venda (R$ 50,00)"],
  ] as const)(
    "recusa %s com alvo %i: a condição já está satisfeita",
    async (direction, target, text) => {
      const { service, repository } = setup();
      const error = await service
        .create("u1", { symbol: "PETR4", direction, targetPriceCents: target }, NOW)
        .catch((e: { code: string; message: string; details: unknown }) => e);
      expect(error).toMatchObject({
        code: "VALIDATION_ERROR",
        message: expect.stringContaining(text),
        details: { issues: [expect.objectContaining({ path: "targetPriceCents" })] },
      });
      expect((error as { message: string }).message).toContain("O preço atual de PETR4 (R$ 58,00)");
      expect(repository.insert).not.toHaveBeenCalled();
    },
  );

  it("sem cotação no momento, aceita normalmente", async () => {
    const { service, repository } = setup({ priceCents: null });
    await expect(
      service.create("u1", { symbol: "PETR4", direction: "buy", targetPriceCents: 9_999 }, NOW),
    ).resolves.toMatchObject({ currentPriceCents: null, distanceCents: null, distancePct: null });
    expect(repository.insert).toHaveBeenCalled();
  });

  it("ativo fora do catálogo é 422", async () => {
    const { service } = setup();
    await expect(
      service.create("u1", { symbol: "XPTO3", direction: "buy", targetPriceCents: 1 }, NOW),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", message: "Não encontramos esse ativo." });
  });

  it("limite do plano: recurso fora do plano ou ativos no máximo", async () => {
    const blocked = setup({ allowed: false });
    await expect(
      blocked.service.create(
        "u1",
        { symbol: "PETR4", direction: "buy", targetPriceCents: 5000 },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "PLAN_LIMIT_REACHED", details: { feature: "price_alerts" } });

    const full = setup({ limit: 2 });
    await expect(
      full.service.create("u1", { symbol: "PETR4", direction: "buy", targetPriceCents: 5000 }, NOW),
    ).rejects.toMatchObject({ code: "PLAN_LIMIT_REACHED" });
    expect(full.repository.lockUserAlerts).toHaveBeenCalled();
    expect(full.repository.insert).not.toHaveBeenCalled();

    const room = setup({ limit: 3 });
    await room.service.create(
      "u1",
      { symbol: "PETR4", direction: "buy", targetPriceCents: 5000 },
      NOW,
    );
    expect(room.repository.insert).toHaveBeenCalled();
  });

  it("editar: revalida a condição e recusa alerta já disparado", async () => {
    const { service, repository } = setup();
    await expect(service.update("u1", "a1", { direction: "sell" }, NOW)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
    await expect(
      service.update("u1", "a1", { targetPriceCents: 5500 }, NOW),
    ).resolves.toMatchObject({ targetPriceCents: 5500, direction: "buy" });

    repository.find.mockResolvedValueOnce(
      row({ status: "triggered", triggeredAt: NOW, triggeredPriceCents: 4900 }),
    );
    await expect(service.update("u1", "a1", { targetPriceCents: 4000 }, NOW)).rejects.toMatchObject(
      {
        code: "CONFLICT",
      },
    );
  });
});
