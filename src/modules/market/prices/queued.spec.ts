import type { DbExecutor } from "@/infra/database";
import type { FetchPricesJobData } from "@/infra/queue";
import type { PriceFetchRequester } from "./price-fetch.requester";
import { QueuedFxSource } from "./queued-fx.source";
import { QueuedUsPriceProvider } from "./queued-us.provider";
import { memoryPrices } from "./testing";

const OPEN = new Date("2026-11-09T16:00:00Z"); // segunda, 11h em NY e 13h em SP

/** API falsa: lê da memória; o "worker" grava o que `onRequest` mandar e responde. */
function setup(
  onRequest: (data: FetchPricesJobData, prices: ReturnType<typeof memoryPrices>) => void,
) {
  const prices = memoryPrices();
  const reader = { read: <T>(fn: (db: DbExecutor) => Promise<T>) => fn({} as DbExecutor) };
  const requests: FetchPricesJobData[] = [];
  const requester = {
    request: jest.fn((data: FetchPricesJobData) => {
      requests.push(data);
      onRequest(data, prices);
      return Promise.resolve(true);
    }),
  };
  const deps = [reader, prices.repository, requester as unknown as PriceFetchRequester] as const;
  return {
    prices,
    requests,
    requester,
    us: new QueuedUsPriceProvider(...deps),
    fx: new QueuedFxSource(...deps),
  };
}

const saveQuote = (
  prices: ReturnType<typeof memoryPrices>,
  symbol: string,
  micCode: string,
  fetchedAt: Date,
) =>
  prices.repository.upsertCachedPrice({} as DbExecutor, {
    symbol,
    micCode,
    currency: "USD",
    price: "350.79",
    source: "twelve_data",
    delayed: false,
    fetchedAt,
  });

describe("QueuedUsPriceProvider (API)", () => {
  it("cache vazio: pede ao worker só os que faltam e lê de novo", async () => {
    const { us, requests } = setup((data, prices) => {
      for (const quote of data.quotes ?? [])
        void saveQuote(prices, quote.symbol, quote.micCode, OPEN);
    });
    const result = await us.getQuotes(
      [
        { symbol: "AAPL", micCode: "XNAS" },
        { symbol: "VUAA", micCode: "XLON" },
      ],
      OPEN,
    );
    expect(requests).toEqual([{ quotes: [{ symbol: "AAPL", micCode: "XNAS" }] }]);
    expect(result.get("AAPL@XNAS")?.price).toBe("350.79");
    expect(result.get("VUAA@XLON")).toBeNull();
  });

  it("cache válido: não pede nada", async () => {
    const { us, prices, requester } = setup(() => undefined);
    await saveQuote(prices, "AAPL", "XNAS", new Date(OPEN.getTime() - 60_000));
    const result = await us.getQuotes([{ symbol: "AAPL", micCode: "XNAS" }], OPEN);
    expect(result.get("AAPL@XNAS")?.price).toBe("350.79");
    expect(requester.request).not.toHaveBeenCalled();
  });

  it("worker não atualizou: serve o vencido; sem nada, null", async () => {
    const { us, prices } = setup(() => undefined);
    const old = new Date(OPEN.getTime() - 60 * 60_000);
    await saveQuote(prices, "AAPL", "XNAS", old);
    const result = await us.getQuotes(
      [
        { symbol: "AAPL", micCode: "XNAS" },
        { symbol: "SPY", micCode: "ARCX" },
      ],
      OPEN,
    );
    expect(result.get("AAPL@XNAS")).toMatchObject({ price: "350.79", fetchedAt: old });
    expect(result.get("SPY@ARCX")).toBeNull();
  });
});

describe("QueuedFxSource (API)", () => {
  const spot = (prices: ReturnType<typeof memoryPrices>, fetchedAt: Date) =>
    prices.repository.upsertFxRates({} as DbExecutor, [
      {
        pair: "USD-BRL",
        rateDate: "2026-11-09",
        kind: "spot",
        rate: "5.387",
        quotedAt: fetchedAt,
        source: "brapi",
        fetchedAt,
      },
    ]);

  it("câmbio do momento: pede ao worker quando falta e lê de novo", async () => {
    const { fx, requests } = setup((data, prices) => {
      if (data.fxCurrent) void spot(prices, OPEN);
    });
    await expect(fx.current("USD-BRL", OPEN)).resolves.toMatchObject({
      rate: "5.387",
      kind: "spot",
    });
    expect(requests).toEqual([{ fxCurrent: true }]);
  });

  it("câmbio do momento salvo há menos de meia hora: não pede", async () => {
    const { fx, prices, requester } = setup(() => undefined);
    await spot(prices, new Date(OPEN.getTime() - 10 * 60_000));
    await expect(fx.current("USD-BRL", OPEN)).resolves.toMatchObject({ rate: "5.387" });
    expect(requester.request).not.toHaveBeenCalled();
  });

  it("fechamento de um dia: pede o dia ao worker; sem resposta, null", async () => {
    const { fx, requests } = setup(() => undefined);
    await expect(fx.on("USD-BRL", "2026-11-04", OPEN)).resolves.toBeNull();
    expect(requests).toEqual([{ fxDays: ["2026-11-04"] }]);
  });
});
