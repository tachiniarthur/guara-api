import { AppConfig, type Env } from "@/config";
import type { BrapiPriceProvider } from "./brapi.provider";
import type { PriceQuote, PriceTarget } from "./price-provider";
import { priceKey } from "./price-provider";
import { PriceRouter, marketOf } from "./price-router";
import type { TwelveDataPriceProvider } from "./twelve-data.provider";
import { UsQuotesLicense } from "./us-quotes-license";

const NOW = new Date("2026-11-09T16:00:00Z");
const ME = "6f1c1d3e-8a1b-4c3d-9e2f-0a1b2c3d4e5f";
const OTHER = "0a0a0a0a-8a1b-4c3d-9e2f-0a1b2c3d4e5f";

const fakeProvider = (source: "brapi" | "twelve_data") => ({
  source,
  getQuotes: jest.fn((targets: PriceTarget[]) =>
    Promise.resolve(
      new Map(
        targets.map((target): [string, PriceQuote] => [
          priceKey(target.symbol, target.micCode),
          {
            symbol: target.symbol,
            micCode: target.micCode,
            price: "1",
            previousClose: null,
            changePercent: null,
            currency: source === "brapi" ? "BRL" : "USD",
            asOf: null,
            fetchedAt: NOW,
            source,
            delayed: source === "brapi",
          },
        ]),
      ),
    ),
  ),
});

function setup(license: "dev" | "commercial", allowed: string[] = [ME]) {
  const brapi = fakeProvider("brapi");
  const twelve = fakeProvider("twelve_data");
  const config = new AppConfig({
    TWELVE_DATA_LICENSE: license,
    TWELVE_DATA_ALLOWED_USER_IDS: allowed,
  } as unknown as Env);
  const router = new PriceRouter(
    brapi as unknown as BrapiPriceProvider,
    twelve as unknown as TwelveDataPriceProvider,
    new UsQuotesLicense(config),
  );
  return { router, brapi, twelve };
}

const targets: PriceTarget[] = [
  { symbol: "PETR4", micCode: null },
  { symbol: "ITUB4", micCode: "BVMF" },
  { symbol: "AAPL", micCode: "XNAS" },
  { symbol: "VUAA", micCode: "XLON" },
];

describe("marketOf", () => {
  it("B3 sem MIC ou BVMF; EUA pelos MICs; o resto fica de fora", () => {
    expect(marketOf(null)).toBe("br");
    expect(marketOf("BVMF")).toBe("br");
    expect(marketOf("XNAS")).toBe("us");
    expect(marketOf("ARCX")).toBe("us");
    expect(marketOf("XLON")).toBeNull();
  });
});

describe("PriceRouter", () => {
  it("B3 vai para a Brapi, EUA para a Twelve Data, Europa fica null", async () => {
    const { router, brapi, twelve } = setup("dev");
    const result = await router.getQuotes(ME, targets, NOW);
    expect(brapi.getQuotes).toHaveBeenCalledWith(
      [
        { symbol: "PETR4", micCode: null },
        { symbol: "ITUB4", micCode: null },
      ],
      NOW,
      {},
    );
    expect(twelve.getQuotes).toHaveBeenCalledWith([{ symbol: "AAPL", micCode: "XNAS" }], NOW, {});
    expect(result.get("PETR4")?.source).toBe("brapi");
    expect(result.get("ITUB4@BVMF")?.source).toBe("brapi");
    expect(result.get("AAPL@XNAS")?.source).toBe("twelve_data");
    expect(result.get("VUAA@XLON")).toBeNull();
  });

  it("licença dev: fora da allowlist, EUA vem null sem chamar o provedor", async () => {
    const { router, twelve } = setup("dev");
    const result = await router.getQuotes(OTHER, targets, NOW);
    expect(result.get("AAPL@XNAS")).toBeNull();
    expect(result.get("PETR4")?.price).toBe("1");
    expect(twelve.getQuotes).not.toHaveBeenCalled();
  });

  it("licença commercial libera todos; o worker sempre passa", async () => {
    expect(
      (await setup("commercial", []).router.getQuotes(OTHER, targets, NOW)).get("AAPL@XNAS"),
    ).not.toBeNull();
    expect(
      (await setup("dev", []).router.getQuotes("worker", targets, NOW)).get("AAPL@XNAS"),
    ).not.toBeNull();
  });
});
