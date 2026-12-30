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
  // O relógio da busca anda com o do sistema: parado, as datas do teste são exatas.
  beforeEach(() => void jest.spyOn(Date, "now").mockReturnValue(OPEN.getTime()));
  afterEach(() => jest.restoreAllMocks());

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

  describe("busca de fundo (worker)", () => {
    /** Relógio do sistema que só anda quando a busca espera. */
    function withClock(perMinute: number, perDay: number) {
      const context = setup(perMinute, perDay);
      let time = OPEN.getTime();
      jest.spyOn(Date, "now").mockImplementation(() => time);
      context.provider.useSleep((ms) => {
        context.sleeps.push(ms);
        time += ms;
        return Promise.resolve();
      });
      return context;
    }

    it("429: espera o próximo minuto, repete e segue com os outros", async () => {
      const { provider, client, sleeps } = withClock(8, 800);
      client.getQuote.mockRejectedValueOnce(
        new UpstreamError("twelve-data", "rate_limited", 429, "x"),
      );
      const result = await provider.getQuotes([AAPL, SPY], OPEN, { background: true });
      expect(result.get("AAPL@XNAS")?.price).toBe("350.79");
      expect(result.get("SPY@ARCX")?.price).toBe("715.33");
      expect(client.getQuote).toHaveBeenCalledTimes(3);
      expect(sleeps).toEqual([60_000]);
    });

    it("cota do minuto cheia: usa metade dela, espera e continua", async () => {
      // 80% de 3 = 2 por minuto; de fundo, 1.
      const { provider, client, sleeps } = withClock(3, 800);
      const result = await provider.getQuotes([AAPL, SPY], OPEN, { background: true });
      expect(result.get("SPY@ARCX")?.price).toBe("715.33");
      expect(client.getQuote).toHaveBeenCalledTimes(2);
      expect(sleeps).toEqual([60_000]);
    });

    it("cota do dia gasta: não espera", async () => {
      const { provider, sleeps } = withClock(100, 1);
      const result = await provider.getQuotes([AAPL, SPY], OPEN, { background: true });
      expect(result.get("SPY@ARCX")).toBeNull();
      expect(sleeps).toEqual([]);
    });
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
