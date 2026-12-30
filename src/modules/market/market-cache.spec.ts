import { UpstreamError } from "@/integrations";
import { memoryMarketCache } from "./testing";

const outage = new UpstreamError("brapi", "unavailable", 503, "x");

describe("MarketCache.remember", () => {
  it("busca uma vez e serve o cache", async () => {
    const { marketCache } = memoryMarketCache();
    const fetch = jest.fn(() => Promise.resolve(1));
    await expect(marketCache.remember("k", 60, fetch)).resolves.toEqual({ value: 1, stale: false });
    await expect(marketCache.remember("k", 60, fetch)).resolves.toEqual({ value: 1, stale: false });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("depois de uma falha, os próximos recebem a cópia sem esperar a fonte de novo", async () => {
    const { marketCache, store } = memoryMarketCache();
    await marketCache.write("k", 1, 60);
    store.delete("market:k");
    const fetch = jest.fn(() => Promise.reject(outage));
    await expect(marketCache.remember("k", 60, fetch)).resolves.toEqual({ value: 1, stale: true });
    await expect(marketCache.remember("k", 60, fetch)).resolves.toEqual({ value: 1, stale: true });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("sem cópia, cada pedido tenta a fonte e a falha sobe", async () => {
    const { marketCache } = memoryMarketCache();
    const fetch = jest.fn(() => Promise.reject(outage));
    await expect(marketCache.remember("k", 60, fetch)).rejects.toBe(outage);
    await expect(marketCache.remember("k", 60, fetch)).rejects.toBe(outage);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
