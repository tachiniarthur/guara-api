import type { ServiceDatabase } from "@/infra/database";
import type { BelongingsTotals } from "@/modules/belongings/belongings-totals.service";
import type { PricesService } from "@/modules/market/prices";
import type { QuotesService } from "@/modules/market/quotes.service";
import {
  type InvestmentsRepository,
  NO_PROVIDER_DETAILS,
  type PositionRow,
} from "./investments.repository";
import { PortfolioSnapshotService } from "./portfolio-snapshot.service";

const NOW = new Date("2026-10-21T00:00:00Z"); // 21h de 20/10 em São Paulo

const position = (userId: string, overrides: Partial<PositionRow> = {}): PositionRow => ({
  id: `p-${userId}`,
  userId,
  assetClass: "equities",
  instrumentType: "stock",
  name: "Petrobras",
  symbol: "PETR4",
  risk: "high",
  quantity: "10.00000000",
  averagePriceCents: 3000,
  manualValueCents: null,
  manualValueDate: null,
  country: "BR",
  source: "manual",
  externalId: null,
  keptSeparateAt: null,
  ...NO_PROVIDER_DETAILS,
  micCode: null,
  currency: "BRL",
  originalAveragePrice: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

function setup(users: string[], failing: string[] = []) {
  const db = { transaction: jest.fn((fn: (tx: unknown) => unknown) => fn({})) };
  const repository = {
    listUsersWithPositions: jest.fn((_db: unknown, after: string | null) =>
      Promise.resolve(after === null ? users : []),
    ),
    listPositions: jest.fn((_db: unknown, userId: string) =>
      failing.includes(userId)
        ? Promise.reject(new Error("boom"))
        : Promise.resolve([position(userId)]),
    ),
    insertSnapshot: jest.fn(() => Promise.resolve(true)),
  };
  const belongings = {
    of: jest.fn(() =>
      Promise.resolve({ count: 1, valueCents: 1000, debtCents: 400, netCents: 600 }),
    ),
  };
  const quotes = {
    getQuotesOrFail: jest.fn(() =>
      Promise.resolve(
        new Map([["PETR4", { priceCents: 5800, quotedAt: "2026-10-20T20:00:00.000Z" }]]),
      ),
    ),
  };
  const prices = {
    quotesInBrl: jest.fn(() =>
      Promise.resolve(
        new Map([
          [
            "AAPL@XNAS",
            {
              quote: { asOf: new Date("2026-10-20T19:59:00Z") },
              priceBrlCents: 188971,
              fx: null,
            },
          ],
        ]),
      ),
    ),
  };
  const service = new PortfolioSnapshotService(
    { db } as unknown as ServiceDatabase,
    repository as unknown as InvestmentsRepository,
    belongings as unknown as BelongingsTotals,
    quotes as unknown as QuotesService,
    prices as unknown as PricesService,
  );
  return { service, repository, quotes, prices };
}

describe("PortfolioSnapshotService", () => {
  it("grava a foto do dia de São Paulo com investido, custo e bens", async () => {
    const { service, repository, quotes } = setup(["u1"]);
    await expect(service.snapshotAll(NOW)).resolves.toEqual({
      snapshotDate: "2026-10-20",
      users: 1,
      written: 1,
      failed: 0,
    });
    expect(quotes.getQuotesOrFail).toHaveBeenCalledWith(
      [{ symbol: "PETR4", assetType: "stock" }],
      NOW,
    );
    expect(repository.insertSnapshot).toHaveBeenCalledWith(
      {},
      {
        userId: "u1",
        snapshotDate: "2026-10-20",
        investedValueCents: 58000,
        costCents: 30000,
        unvaluedPositions: 0,
        belongingsNetCents: 600,
        totalCents: 58600,
      },
    );
  });

  it("a falha de um usuário não impede os outros", async () => {
    const { service, repository } = setup(["u1", "u2", "u3"], ["u2"]);
    await expect(service.snapshotAll(NOW)).resolves.toMatchObject({
      users: 3,
      written: 2,
      failed: 1,
    });
    expect(repository.insertSnapshot).toHaveBeenCalledTimes(2);
  });

  it("posição dos EUA entra pelo preço em reais (licença conferida por usuário)", async () => {
    const { service, repository, prices } = setup(["u1"]);
    repository.listPositions.mockResolvedValueOnce([
      position("u1"),
      position("u1", {
        id: "p-us",
        symbol: "AAPL",
        micCode: "XNAS",
        currency: "USD",
        originalAveragePrice: "300",
        averagePriceCents: 160000,
        quantity: "2.00000000",
        country: "US",
      }),
    ]);
    await service.snapshotAll(NOW);
    expect(prices.quotesInBrl).toHaveBeenCalledWith(
      "u1",
      [{ symbol: "AAPL", micCode: "XNAS" }],
      NOW,
    );
    // PETR4: 10 × 58,00 = 580,00; AAPL: 2 × 1.889,71 = 3.779,42.
    expect(repository.insertSnapshot).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ investedValueCents: 58000 + 377942, costCents: 30000 + 320000 }),
    );
  });
});
