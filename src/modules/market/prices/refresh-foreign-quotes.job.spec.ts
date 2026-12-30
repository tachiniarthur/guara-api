import { AppConfig, type Env } from "@/config";
import { BRAPI_CAPABILITIES, type BrapiClient, type TwelveDataClient } from "@/integrations";
import { CreditBudgetService } from "./credit-budget.service";
import { FxRatesService } from "./fx-rates.service";
import { type ForeignListing, ForeignListingsRegistry } from "./foreign-listings.registry";
import { RefreshForeignQuotesJob } from "./refresh-foreign-quotes.job";
import { memoryPrices } from "./testing";
import { TwelveDataPriceProvider } from "./twelve-data.provider";

const OPEN = new Date("2026-11-09T16:00:00Z"); // segunda, 11h em NY

function setup({ perDay = 800 } = {}) {
  const prices = memoryPrices();
  const config = new AppConfig({
    TWELVE_DATA_CREDITS_PER_MINUTE: 100,
    TWELVE_DATA_CREDITS_PER_DAY: perDay,
    TWELVE_DATA_BUDGET_RATIO: 0.8,
  } as unknown as Env);
  const budget = new CreditBudgetService(prices.serviceDb, prices.repository, config);
  const client = {
    configured: true,
    getQuote: jest.fn((symbol: string, micCode: string) =>
      Promise.resolve({
        symbol,
        micCode,
        name: symbol,
        currency: "USD",
        price: "100",
        previousClose: null,
        changePercent: null,
        asOf: OPEN,
        isMarketOpen: true,
      }),
    ),
    searchSymbol: jest.fn(),
  };
  const twelveData = new TwelveDataPriceProvider(
    client as unknown as TwelveDataClient,
    budget,
    prices.serviceDb,
    prices.repository,
  );
  const brapi = { capabilities: BRAPI_CAPABILITIES.free } as unknown as BrapiClient;
  const registry = new ForeignListingsRegistry();
  const job = new RefreshForeignQuotesJob(
    prices.serviceDb,
    prices.repository,
    client as unknown as TwelveDataClient,
    twelveData,
    budget,
    new FxRatesService(prices.serviceDb, prices.repository, brapi),
    registry,
  );
  const hold = (...listings: ForeignListing[]) =>
    registry.registerSource("investments", () => Promise.resolve(listings));
  return { ...prices, client, job, registry, hold };
}

describe("RefreshForeignQuotesJob", () => {
  it("busca só os pares das posições que venceram no cache", async () => {
    const { job, hold, client } = setup();
    hold({ symbol: "AAPL", micCode: "XNAS" }, { symbol: "SPY", micCode: "ARCX" });
    await expect(job.run(OPEN)).resolves.toMatchObject({ held: 2, due: 2, fetched: 2 });
    // 10 minutos depois, ainda valem: nada a buscar.
    await expect(job.run(new Date(OPEN.getTime() + 10 * 60_000))).resolves.toMatchObject({
      due: 0,
      fetched: 0,
    });
    expect(client.getQuote).toHaveBeenCalledTimes(2);
  });

  it("respeita a cota diária: para no teto e deixa o resto para depois", async () => {
    // 80% de 3 = 2 créditos no dia.
    const { job, hold, client } = setup({ perDay: 3 });
    hold(
      { symbol: "AAPL", micCode: "XNAS" },
      { symbol: "SPY", micCode: "ARCX" },
      { symbol: "VOO", micCode: "ARCX" },
    );
    await expect(job.run(OPEN)).resolves.toMatchObject({
      held: 3,
      due: 3,
      fetched: 2,
      creditsLeft: 0,
    });
    const later = new Date(OPEN.getTime() + 20 * 60_000);
    await expect(job.run(later)).resolves.toMatchObject({ fetched: 0, creditsLeft: 0 });
    expect(client.getQuote).toHaveBeenCalledTimes(2);
  });

  it("junta os pares das outras fontes (alertas) e avisa os ouvintes", async () => {
    const { job, hold, registry } = setup();
    hold({ symbol: "AAPL", micCode: "XNAS" });
    registry.registerSource("e2e", () =>
      Promise.resolve([
        { symbol: "aapl", micCode: "xnas" },
        { symbol: "SPY", micCode: "ARCX" },
      ]),
    );
    const heard: string[][] = [];
    registry.onQuotesRefreshed("e2e", (quotes) => {
      heard.push([...quotes.keys()]);
      return Promise.resolve();
    });
    await expect(job.run(OPEN)).resolves.toMatchObject({ held: 2, fetched: 2 });
    expect(heard).toEqual([["AAPL@XNAS", "SPY@ARCX"]]);
  });

  it("nada acompanhado: não busca", async () => {
    const { job, client } = setup();
    await expect(job.run(OPEN)).resolves.toMatchObject({ held: 0, fetched: 0 });
    expect(client.getQuote).not.toHaveBeenCalled();
  });
});
