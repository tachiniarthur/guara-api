import type { ServiceDatabase } from "@/infra/database";
import type {
  CreditPeriod,
  ForeignAssetRow,
  FxKind,
  FxRateRow,
  NewForeignAsset,
  NewFxRate,
  NewPriceCache,
  PriceCacheRow,
  PricesRepository,
} from "./prices.repository";

/**
 * `PricesRepository` em memória para os testes de unidade, com `ServiceDatabase` falso cuja
 * transação desfaz as escritas quando o callback falha (como o Postgres).
 */
export function memoryPrices() {
  const state = {
    assets: new Map<string, ForeignAssetRow>(),
    prices: new Map<string, PriceCacheRow>(),
    fx: new Map<string, FxRateRow>(),
    credits: new Map<string, number>(),
    /** Pares das posições (o que `listHeldForeignListings` devolve). */
    held: [] as Array<{ symbol: string; micCode: string }>,
  };
  const stamp = new Date("2026-01-01T00:00:00Z");
  const creditKey = (w: { provider: string; period: CreditPeriod; periodStart: Date }) =>
    `${w.provider}|${w.period}|${w.periodStart.toISOString()}`;

  const repository = {
    findForeignAsset: (_db: unknown, symbol: string, micCode: string) =>
      Promise.resolve(state.assets.get(`${symbol}@${micCode}`) ?? null),
    upsertForeignAssets: (_db: unknown, rows: NewForeignAsset[]) => {
      for (const row of rows) {
        state.assets.set(`${row.symbol}@${row.micCode}`, {
          exchange: null,
          ...row,
          createdAt: stamp,
          updatedAt: stamp,
        });
      }
      return Promise.resolve();
    },
    findCachedPrices: (_db: unknown, keys: Array<{ symbol: string; micCode: string }>) =>
      Promise.resolve(
        keys.flatMap((key) => {
          const row = state.prices.get(`${key.symbol}@${key.micCode}`);
          return row ? [row] : [];
        }),
      ),
    upsertCachedPrice: (_db: unknown, row: NewPriceCache) => {
      state.prices.set(`${row.symbol}@${row.micCode}`, {
        price: null,
        previousClose: null,
        changePct: null,
        asOf: null,
        ...row,
        createdAt: stamp,
        updatedAt: stamp,
      });
      return Promise.resolve();
    },
    latestFxRate: (
      _db: unknown,
      pair: string,
      kind: FxKind,
      range: { onOrBefore?: string; notBefore?: string } = {},
    ) => {
      const rows = [...state.fx.values()]
        .filter((row) => row.pair === pair && row.kind === kind)
        .filter((row) => !range.onOrBefore || row.rateDate <= range.onOrBefore)
        .filter((row) => !range.notBefore || row.rateDate >= range.notBefore)
        .sort((a, b) => (a.rateDate < b.rateDate ? 1 : -1));
      return Promise.resolve(rows[0] ?? null);
    },
    upsertFxRates: (_db: unknown, rows: NewFxRate[]) => {
      for (const row of rows) {
        state.fx.set(`${row.pair}|${row.rateDate}|${row.kind}`, {
          quotedAt: null,
          ...row,
          createdAt: stamp,
          updatedAt: stamp,
        });
      }
      return Promise.resolve();
    },
    reserveCredits: (
      _db: unknown,
      window: { provider: string; period: CreditPeriod; periodStart: Date },
      credits: number,
      max: number,
    ) => {
      const used = state.credits.get(creditKey(window)) ?? 0;
      if (used + credits > max) return Promise.resolve(false);
      state.credits.set(creditKey(window), used + credits);
      return Promise.resolve(true);
    },
    exhaustCredits: (
      _db: unknown,
      window: { provider: string; period: CreditPeriod; periodStart: Date },
      max: number,
    ) => {
      state.credits.set(
        creditKey(window),
        Math.max(state.credits.get(creditKey(window)) ?? 0, max),
      );
      return Promise.resolve();
    },
    creditsUsed: (
      _db: unknown,
      window: { provider: string; period: CreditPeriod; periodStart: Date },
    ) => Promise.resolve(state.credits.get(creditKey(window)) ?? 0),
    purgeCredits: () => Promise.resolve(0),
    listHeldForeignListings: () => Promise.resolve(state.held),
  };

  const serviceDb = {
    db: {
      transaction: async <T>(callback: (tx: unknown) => Promise<T>): Promise<T> => {
        const credits = new Map(state.credits);
        try {
          return await callback({});
        } catch (error) {
          state.credits = credits;
          throw error;
        }
      },
    },
  };

  return {
    state,
    repository: repository as unknown as PricesRepository,
    serviceDb: serviceDb as unknown as ServiceDatabase,
  };
}
