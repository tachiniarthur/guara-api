import { AppConfig, type Env } from "@/config";
import { type TwelveDataQuote, UpstreamError } from "@/integrations";
import { CreditBudgetService } from "./credit-budget.service";
import { TwelveDataPriceProvider } from "./twelve-data.provider";
import { memoryPrices } from "./testing";

const OPEN = new Date("2026-11-09T16:00:00Z"); // segunda, 11h em NY

const quote = (symbol: string, price: string | null): TwelveDataQuote => ({
  symbol,
  micCode: symbol === "SPY" ? "ARCX" : "XNAS",
  name: symbol,
  currency: "USD",
  price,
  previousClose: "100",
  changePercent: "1.00",
  asOf: new Date("2026-11-09T15:57:00Z"),
  isMarketOpen: true,
});

function setup(perMinute = 8, perDay = 800) {
  const prices = memoryPrices();
  const config = new AppConfig({
    TWELVE_DATA_CREDITS_PER_MINUTE: perMinute,
    TWELVE_DATA_CREDITS_PER_DAY: perDay,
    TWELVE_DATA_BUDGET_RATIO: 0.8,
  } as unknown as Env);
  const budget = new CreditBudgetService(prices.serviceDb, prices.repository, config);
  const client = {
    configured: true,
    getQuote: jest.fn((symbol: string) =>
      Promise.resolve(
        symbol === "ZZZQ" ? null : quote(symbol, symbol === "SPY" ? "715.33" : "350.79"),
      ),
    ),
    searchSymbol: jest.fn(() => Promise.resolve([])),
  };
  const provider = new TwelveDataPriceProvider(client, budget, prices.serviceDb, prices.repository);
  const sleeps: number[] = [];
  provider.useSleep((ms) => {
    sleeps.push(ms);
    return Promise.resolve();
  });
  return { ...prices, client, provider, sleeps };
}

const AAPL = { symbol: "AAPL", micCode: "XNAS" };
const SPY = { symbol: "SPY", micCode: "ARCX" };

describe("TwelveDataPriceProvider", () => {
  it("busca, grava no cache e devolve preço em US$ com asOf", async () => {
    const { provider, state } = setup();
    const result = await provider.getQuotes([AAPL, SPY], OPEN);
    expect(result.get("AAPL@XNAS")).toMatchObject({
      price: "350.79",
      currency: "USD",
      asOf: new Date("2026-11-09T15:57:00Z"),
      source: "twelve_data",
      delayed: false,
    });
    expect(result.get("SPY@ARCX")?.price).toBe("715.33");
    expect(state.prices.get("AAPL@XNAS")).toMatchObject({ price: "350.79", fetchedAt: OPEN });
  });

  it("cache válido não gasta crédito", async () => {
    const { provider, client } = setup();
    await provider.getQuotes([AAPL], OPEN);
    await provider.getQuotes([AAPL], new Date(OPEN.getTime() + 10 * 60_000));
    expect(client.getQuote).toHaveBeenCalledTimes(1);
    await provider.getQuotes([AAPL], new Date(OPEN.getTime() + 16 * 60_000));
    expect(client.getQuote).toHaveBeenCalledTimes(2);
  });

  it("símbolo desconhecido: null, e a resposta vazia fica no cache (não busca de novo)", async () => {
    const { provider, client } = setup();
    const unknown = { symbol: "ZZZQ", micCode: "XNAS" };
    expect((await provider.getQuotes([unknown], OPEN)).get("ZZZQ@XNAS")).toBeNull();
    expect((await provider.getQuotes([unknown], OPEN)).get("ZZZQ@XNAS")).toBeNull();
    expect(client.getQuote).toHaveBeenCalledTimes(1);
  });

  it("bolsa fora dos EUA não chega à fonte", async () => {
    const { provider, client } = setup();
    const result = await provider.getQuotes([{ symbol: "VUAA", micCode: "XLON" }], OPEN);
    expect(result.get("VUAA@XLON")).toBeNull();
    expect(client.getQuote).not.toHaveBeenCalled();
  });

  it("estouro do orçamento: para de buscar e serve o cache vencido ou null", async () => {
    // Teto de 1 crédito por minuto (80% de 2 = 1).
    const { provider, client } = setup(2, 800);
    await provider.getQuotes([AAPL], OPEN);
    const later = new Date(OPEN.getTime() + 20 * 60_000);
    // No mesmo minuto de `later`, só 1 crédito: SPY busca, AAPL (vencido) fica do cache.
    const result = await provider.getQuotes([SPY, AAPL], later);
    expect(client.getQuote).toHaveBeenCalledTimes(2);
    expect(result.get("SPY@ARCX")?.price).toBe("715.33");
    expect(result.get("AAPL@XNAS")).toMatchObject({ price: "350.79", fetchedAt: OPEN });
  });

  it("estouro do orçamento diário sem cache: null, sem chamar a fonte", async () => {
    const { provider, client } = setup(100, 1);
    await provider.getQuotes([AAPL], OPEN);
    const result = await provider.getQuotes([SPY], OPEN);
    expect(result.get("SPY@ARCX")).toBeNull();
    expect(client.getQuote).toHaveBeenCalledTimes(1);
  });

  it("429 na API: não repete, enche o minuto e serve o que tiver", async () => {
    const { provider, client, sleeps } = setup();
    client.getQuote.mockRejectedValueOnce(
      new UpstreamError("twelve-data", "rate_limited", 429, "x"),
    );
    const result = await provider.getQuotes([AAPL, SPY], OPEN);
    expect(result.get("AAPL@XNAS")).toBeNull();
    // O minuto ficou cheio: SPY nem tentou.
    expect(result.get("SPY@ARCX")).toBeNull();
    expect(client.getQuote).toHaveBeenCalledTimes(1);
    expect(sleeps).toEqual([]);
  });

  it("429 no worker: espera e repete", async () => {
    const { provider, client, sleeps } = setup();
    client.getQuote.mockRejectedValueOnce(
      new UpstreamError("twelve-data", "rate_limited", 429, "x"),
    );
    // O minuto real muda durante a espera: o teste só confere que a espera aconteceu.
    jest.spyOn(Date, "now").mockReturnValue(OPEN.getTime());
    const budget = (provider as unknown as { budget: CreditBudgetService }).budget;
    const reserve = jest.spyOn(budget, "reserve");
    reserve.mockResolvedValueOnce(true).mockResolvedValueOnce(true);
    const result = await provider.getQuotes([AAPL], OPEN, { retryOnRateLimit: true });
    expect(result.get("AAPL@XNAS")?.price).toBe("350.79");
    expect(client.getQuote).toHaveBeenCalledTimes(2);
    expect(sleeps).toEqual([60_000]);
    jest.restoreAllMocks();
  });

  it("fonte fora do ar: último preço salvo", async () => {
    const { provider, client } = setup();
    await provider.getQuotes([AAPL], OPEN);
    client.getQuote.mockRejectedValueOnce(
      new UpstreamError("twelve-data", "unavailable", 503, "x"),
    );
    const result = await provider.getQuotes([AAPL], new Date(OPEN.getTime() + 20 * 60_000));
    expect(result.get("AAPL@XNAS")).toMatchObject({ price: "350.79", fetchedAt: OPEN });
  });

  it("sem chave: só o cache", async () => {
    const { provider, client } = setup();
    client.configured = false;
    expect((await provider.getQuotes([AAPL], OPEN)).get("AAPL@XNAS")).toBeNull();
    expect(client.getQuote).not.toHaveBeenCalled();
  });
});
