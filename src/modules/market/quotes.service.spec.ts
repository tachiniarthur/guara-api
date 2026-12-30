import { type BrapiClient, UpstreamError } from "@/integrations";
import { QuotesService } from "./quotes.service";
import { brapiQuote, freeCapabilities, memoryMarketCache } from "./testing";

// Terça, 11h em SP: pregão aberto.
const OPEN = new Date("2026-10-20T14:00:00Z");
// Terça, 21h em SP: fechado; próxima abertura em 13 h.
const CLOSED = new Date("2026-10-21T00:00:00Z");

function setup() {
  const { store, marketCache } = memoryMarketCache();
  const brapi = {
    capabilities: freeCapabilities,
    getQuotes: jest.fn((symbols: string[]) =>
      Promise.resolve(symbols.filter((s) => s !== "XXXX3").map((s) => brapiQuote(s, 1234))),
    ),
    getCryptoQuotes: jest.fn((symbols: string[]) =>
      Promise.resolve(symbols.map((s) => brapiQuote(s, 61234567))),
    ),
  };
  const service = new QuotesService(brapi as unknown as BrapiClient, marketCache);
  return { service, brapi, store };
}

describe("QuotesService", () => {
  it("busca o que falta, grava no cache e não repete a chamada", async () => {
    const { service, brapi, store } = setup();
    const first = await service.getQuotes([{ symbol: "PETR4", assetType: "stock" }], OPEN);
    expect(first.get("PETR4")).toMatchObject({ priceCents: 1234, fetchedAt: OPEN.toISOString() });
    expect(store.get("market:quote:PETR4")?.ttl).toBe(30 * 60);

    await service.getQuotes([{ symbol: "PETR4", assetType: "stock" }], OPEN);
    expect(brapi.getQuotes).toHaveBeenCalledTimes(1);
  });

  it("fora do pregão guarda até a abertura; cripto usa o intervalo do plano", async () => {
    const { service, store } = setup();
    await service.getQuotes(
      [
        { symbol: "PETR4", assetType: "stock" },
        { symbol: "BTC", assetType: "crypto" },
      ],
      CLOSED,
    );
    expect(store.get("market:quote:PETR4")?.ttl).toBe(13 * 3600);
    expect(store.get("market:quote:BTC")?.ttl).toBe(30 * 60);
  });

  it("pedidos simultâneos do mesmo ticker viram uma chamada só", async () => {
    const { service, brapi } = setup();
    const ask = () => service.getQuotes([{ symbol: "PETR4", assetType: "stock" }], OPEN);
    const answers = await Promise.all([ask(), ask(), ask()]);
    expect(brapi.getQuotes).toHaveBeenCalledTimes(1);
    for (const quotes of answers) expect(quotes.get("PETR4")).toMatchObject({ priceCents: 1234 });
  });

  it("ticker sem cotação vira null e também vai para o cache, por menos tempo", async () => {
    const { service, brapi, store } = setup();
    const quotes = await service.getQuotes([{ symbol: "XXXX3", assetType: "stock" }], CLOSED);
    expect(quotes.get("XXXX3")).toBeNull();
    expect(store.get("market:quote:XXXX3")?.ttl).toBe(3600);
    expect(store.has("market:stale:quote:XXXX3")).toBe(false);

    await service.getQuotes([{ symbol: "XXXX3", assetType: "stock" }], CLOSED);
    expect(brapi.getQuotes).toHaveBeenCalledTimes(1);
  });

  it("a falha de um lote não descarta as cotações dos outros", async () => {
    const { service, brapi } = setup();
    brapi.getQuotes.mockRejectedValueOnce(new UpstreamError("brapi", "unavailable", 503, "x"));
    const quotes = await service.getQuotes(
      [
        { symbol: "PETR4", assetType: "stock" },
        { symbol: "VALE3", assetType: "stock" },
      ],
      OPEN,
    );
    expect(quotes.get("PETR4")).toBeNull();
    expect(quotes.get("VALE3")).toMatchObject({ priceCents: 1234 });
  });

  it("sem cotação e fonte fora do ar são diferentes para quem pede certeza", async () => {
    const { service, brapi } = setup();
    brapi.getQuotes.mockResolvedValueOnce([]);
    const target = { symbol: "PETR4", assetType: "stock" } as const;
    await expect(service.getQuotesOrFail([target], OPEN)).resolves.toEqual(
      new Map([["PETR4", null]]),
    );
    brapi.getQuotes.mockRejectedValue(new UpstreamError("brapi", "unavailable", 503, "x"));
    await expect(
      service.getQuotesOrFail([{ symbol: "VALE3", assetType: "stock" }], OPEN),
    ).rejects.toThrow("VALE3");
  });

  it("se a Brapi falha, serve a última cotação conhecida ou null, sem gravar", async () => {
    const { service, brapi, store } = setup();
    await service.getQuotes([{ symbol: "PETR4", assetType: "stock" }], OPEN);
    store.delete("market:quote:PETR4"); // expirou

    brapi.getQuotes.mockRejectedValue(new UpstreamError("brapi", "rate_limited", 429, "HTTP 429"));
    const quotes = await service.getQuotes(
      [
        { symbol: "PETR4", assetType: "stock" },
        { symbol: "VALE3", assetType: "stock" },
      ],
      OPEN,
    );
    expect(quotes.get("PETR4")).toMatchObject({ priceCents: 1234 });
    expect(quotes.get("VALE3")).toBeNull();
    expect(store.has("market:quote:PETR4")).toBe(false);
  });

  it("erro que não é da fonte sobe", async () => {
    const { service, brapi } = setup();
    brapi.getQuotes.mockRejectedValueOnce(new TypeError("bug"));
    await expect(
      service.getQuotes([{ symbol: "PETR4", assetType: "stock" }], OPEN),
    ).rejects.toThrow("bug");
  });

  it("refresh ignora o cache", async () => {
    const { service, brapi } = setup();
    await service.getQuotes([{ symbol: "PETR4", assetType: "stock" }], OPEN);
    await service.refresh([{ symbol: "PETR4", assetType: "stock" }], OPEN);
    expect(brapi.getQuotes).toHaveBeenCalledTimes(2);
  });
});
