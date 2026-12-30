import type { CacheService } from "@/infra/cache";
import { BRAPI_CAPABILITIES, type BrapiCapabilities, type BrapiQuote } from "@/integrations";
import { MarketCache } from "./market-cache";

/** Cache em memória com TTL anotado, para os testes de unidade do mercado. */
export function memoryMarketCache() {
  const store = new Map<string, { value: unknown; ttl: number }>();
  const cache = {
    get: (key: string) => Promise.resolve(store.get(key)?.value ?? null),
    set: (key: string, value: unknown, ttl: number) => {
      store.set(key, { value: JSON.parse(JSON.stringify(value)) as unknown, ttl });
      return Promise.resolve();
    },
    setIfAbsent: (key: string, value: unknown, ttl: number) => {
      if (store.has(key)) return Promise.resolve(false);
      store.set(key, { value, ttl });
      return Promise.resolve(true);
    },
  };
  return { store, marketCache: new MarketCache(cache as unknown as CacheService) };
}

export const freeCapabilities: BrapiCapabilities = BRAPI_CAPABILITIES.free;

export function brapiQuote(symbol: string, priceCents: number): BrapiQuote {
  return {
    requestedSymbol: symbol,
    symbol,
    name: symbol,
    currency: "BRL",
    priceCents,
    previousCloseCents: null,
    dayHighCents: null,
    dayLowCents: null,
    week52HighCents: null,
    week52LowCents: null,
    changePercent: "1.00",
    quotedAt: new Date("2026-10-20T14:00:00Z"),
  };
}
