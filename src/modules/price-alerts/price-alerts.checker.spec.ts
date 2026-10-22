import type { ServiceDatabase } from "@/infra/database";
import type { QuotedSymbolsRegistry } from "@/modules/market/quoted-symbols.registry";
import type { QuoteSnapshot, QuotesService } from "@/modules/market/quotes.service";
import type { Notifier } from "@/modules/notifications/notifier.service";
import { PriceAlertsChecker } from "./price-alerts.checker";
import type { PriceAlertRow, PriceAlertsRepository } from "./price-alerts.repository";

const NOW = new Date("2026-10-20T14:00:00Z");

const alert = (id: string, overrides: Partial<PriceAlertRow> = {}): PriceAlertRow => ({
  id,
  userId: "u1",
  symbol: "PETR4",
  direction: "buy",
  targetPriceCents: 6000,
  status: "active",
  triggeredAt: null,
  triggeredPriceCents: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

const snapshot = (priceCents: number | null, fetchedAt = NOW): QuoteSnapshot => ({
  symbol: "PETR4",
  priceCents,
  previousCloseCents: null,
  changePercent: null,
  dayHighCents: null,
  dayLowCents: null,
  week52HighCents: null,
  week52LowCents: null,
  quotedAt: null,
  fetchedAt: fetchedAt.toISOString(),
});

function setup() {
  const active = new Set(["a1", "a2"]);
  const db = { transaction: jest.fn((fn: (tx: unknown) => unknown) => fn({})) };
  const repository = {
    listTriggerable: jest.fn(() => Promise.resolve([alert("a1"), alert("a2")])),
    // Simula o `WHERE status = 'active'`: só a primeira chamada por alerta ganha.
    markTriggered: jest.fn((_tx: unknown, _u: string, id: string, priceCents: number) =>
      Promise.resolve(
        active.delete(id)
          ? alert(id, { status: "triggered", triggeredPriceCents: priceCents })
          : null,
      ),
    ),
    listActiveSymbols: jest.fn(),
  };
  const notifier = { notify: jest.fn(() => Promise.resolve({ id: "n", created: true })) };
  const checker = new PriceAlertsChecker(
    { db } as unknown as ServiceDatabase,
    repository as unknown as PriceAlertsRepository,
    { registerSource: jest.fn(), onQuotesRefreshed: jest.fn() } as unknown as QuotedSymbolsRegistry,
    { refreshSeconds: 1800 } as unknown as QuotesService,
    notifier as unknown as Notifier,
  );
  return { checker, repository, notifier };
}

describe("PriceAlertsChecker", () => {
  it("dispara uma vez só, com notify na mesma transação e dedupeKey do alerta", async () => {
    const { checker, notifier } = setup();
    const quotes = new Map([["PETR4", snapshot(5800)]]);
    const [first, second] = await Promise.all([
      checker.check(quotes, NOW),
      checker.check(quotes, NOW),
    ]);
    expect(first.triggered + second.triggered).toBe(2);
    expect(notifier.notify).toHaveBeenCalledTimes(2);
    expect(notifier.notify).toHaveBeenCalledWith({}, "u1", {
      type: "price_alert_triggered",
      data: {
        alertId: "a1",
        symbol: "PETR4",
        direction: "buy",
        targetPriceCents: 6000,
        priceCents: 5800,
      },
      dedupeKey: "price-alert:a1",
    });
    await expect(checker.check(quotes, NOW)).resolves.toEqual({ checkedSymbols: 1, triggered: 0 });
  });

  it("ignora ticker sem preço e cópia antiga (fonte fora do ar)", async () => {
    const { checker, repository } = setup();
    const old = new Date(NOW.getTime() - 2 * 1800 * 1000 - 1);
    await expect(
      checker.check(
        new Map<string, QuoteSnapshot | null>([
          ["PETR4", snapshot(5800, old)],
          ["VALE3", snapshot(null)],
          ["ITUB4", null],
        ]),
        NOW,
      ),
    ).resolves.toEqual({ checkedSymbols: 0, triggered: 0 });
    expect(repository.listTriggerable).not.toHaveBeenCalled();
  });

  it("a falha de um disparo não impede os outros", async () => {
    const { checker, notifier } = setup();
    notifier.notify.mockRejectedValueOnce(new Error("redis fora"));
    await expect(checker.check(new Map([["PETR4", snapshot(5800)]]), NOW)).resolves.toEqual({
      checkedSymbols: 1,
      triggered: 1,
    });
  });
});
