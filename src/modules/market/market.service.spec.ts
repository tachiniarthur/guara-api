import type { Database } from "@/infra/database";
import {
  BRAPI_CAPABILITIES,
  type BrapiCapabilities,
  type BrapiDividends,
  UpstreamError,
} from "@/integrations";
import type { MarketDataService } from "./market-data.service";
import type { AssetRow, MarketRepository } from "./market.repository";
import { MarketService } from "./market.service";
import type { PricesService } from "./prices";
import type { QuotesService } from "./quotes.service";

const NOW = new Date("2026-10-20T14:00:00Z");

const asset = (symbol: string, assetType: string): AssetRow => ({
  symbol,
  name: symbol,
  longName: null,
  assetType,
  sector: null,
  logoUrl: null,
  currency: "BRL",
  isActive: true,
  lastSyncedAt: NOW,
  createdAt: NOW,
  updatedAt: NOW,
});

/** Dias úteis até 2026-10-20, alternando +1,2% e −0,9% (sobe no longo prazo, com oscilação). */
function history() {
  const points = [];
  let price = 50;
  for (let i = 380; i >= 0; i -= 1) {
    const date = new Date(Date.UTC(2026, 9, 20 - i));
    if (date.getUTCDay() === 0 || date.getUTCDay() === 6) continue;
    price *= points.length % 2 === 0 ? 1.012 : 0.991;
    points.push({
      date: date.toISOString().slice(0, 10),
      closeCents: Math.round(price * 100),
      adjustedClose: price.toFixed(4),
    });
  }
  return points;
}

const DIVIDENDS: BrapiDividends = {
  cash: [
    {
      label: "JCP",
      ratePerShare: "0.2",
      lastDatePrior: "2026-08-21",
      exDate: null,
      paymentDate: null,
      relatedTo: null,
    },
    {
      label: "DIVIDENDO",
      ratePerShare: "0.3",
      lastDatePrior: "2026-03-10",
      exDate: null,
      paymentDate: null,
      relatedTo: null,
    },
    // Mais de 12 meses: fora da soma.
    {
      label: "DIVIDENDO",
      ratePerShare: "0.9",
      lastDatePrior: "2025-10-20",
      exDate: null,
      paymentDate: null,
      relatedTo: null,
    },
    // Data com no futuro: anunciado, ainda não conta.
    {
      label: "JCP",
      ratePerShare: "0.5",
      lastDatePrior: "2026-11-30",
      exDate: null,
      paymentDate: null,
      relatedTo: null,
    },
  ],
  events: [
    {
      label: "DESDOBRAMENTO",
      factor: "2",
      description: "2 para 1",
      lastDatePrior: "2008-04-25",
      exDate: null,
    },
  ],
};

function setup(capabilities: BrapiCapabilities, rows: AssetRow[] = [asset("PETR4", "stock")]) {
  const database = { withUser: (_userId: string, fn: (tx: unknown) => unknown) => fn({}) };
  const repository = {
    findBySymbols: jest.fn((_db: unknown, symbols: string[]) =>
      Promise.resolve(rows.filter((row) => symbols.includes(row.symbol))),
    ),
  };
  const quotes = {
    getQuotes: jest.fn((targets: { symbol: string }[]) =>
      Promise.resolve(
        new Map(
          targets.map((target) => [
            target.symbol,
            { symbol: target.symbol, priceCents: 2500, fetchedAt: NOW.toISOString() },
          ]),
        ),
      ),
    ),
  };
  const data = {
    capabilities,
    history: jest.fn(() => Promise.resolve({ value: history(), stale: false })),
    cdiDaily: jest.fn(() =>
      Promise.resolve({
        value: history().map((point) => ({ date: point.date, value: "0.05" })),
        stale: false,
      }),
    ),
    dividends: jest.fn(() => Promise.resolve({ value: DIVIDENDS, stale: false })),
    balanceSheet: jest.fn(() =>
      Promise.resolve({
        value: {
          endDate: "2025-12-31",
          totalAssetsCents: 100,
          totalLiabilitiesCents: 60,
          equityCents: 40,
          cashCents: 10,
        },
        stale: false,
      }),
    ),
  };
  const prices = {
    quotesInBrl: jest.fn(
      (_viewer: string, targets: Array<{ symbol: string; micCode: string | null }>) =>
        Promise.resolve(
          new Map(
            targets.map((target) => [
              target.micCode ? `${target.symbol}@${target.micCode}` : target.symbol,
              target.symbol === "AAPL"
                ? {
                    quote: {
                      symbol: "AAPL",
                      micCode: "XNAS",
                      price: "350.79",
                      previousClose: "342.37",
                      changePercent: "2.46",
                      currency: "USD",
                      asOf: new Date("2026-11-09T15:57:00Z"),
                      fetchedAt: new Date("2026-11-09T16:00:00Z"),
                      source: "twelve_data",
                      delayed: false,
                    },
                    priceBrlCents: 188971,
                    fx: {
                      pair: "USD-BRL",
                      rate: "5.387",
                      date: "2026-11-09",
                      kind: "spot",
                      quotedAt: null,
                    },
                  }
                : null,
            ]),
          ),
        ),
    ),
  };
  const service = new MarketService(
    database as unknown as Database,
    repository as unknown as MarketRepository,
    quotes as unknown as QuotesService,
    data as unknown as MarketDataService,
    prices as unknown as PricesService,
  );
  return { service, data, quotes, prices };
}

describe("MarketService", () => {
  describe("assetQuote", () => {
    it("ativo dos EUA: preço em US$, valor em reais, câmbio e asOf", async () => {
      const { service, prices } = setup(BRAPI_CAPABILITIES.free);
      await expect(service.assetQuote("u", "AAPL", "XNAS", NOW)).resolves.toEqual({
        symbol: "AAPL",
        micCode: "XNAS",
        currency: "USD",
        price: "350.79",
        previousClose: "342.37",
        changePercent: "2.46",
        priceBrlCents: 188971,
        fx: { pair: "USD-BRL", rate: "5.387", date: "2026-11-09", kind: "spot" },
        asOf: "2026-11-09T15:57:00.000Z",
        fetchedAt: "2026-11-09T16:00:00.000Z",
        source: "twelve_data",
        delayed: false,
      });
      expect(prices.quotesInBrl).toHaveBeenCalledWith(
        "u",
        [{ symbol: "AAPL", micCode: "XNAS" }],
        NOW,
      );
    });

    it("sem cotação: tudo null (nunca 404); BVMF vira B3 sem MIC", async () => {
      const { service } = setup(BRAPI_CAPABILITIES.free);
      await expect(service.assetQuote("u", "PETR4", "BVMF", NOW)).resolves.toEqual({
        symbol: "PETR4",
        micCode: null,
        currency: null,
        price: null,
        previousClose: null,
        changePercent: null,
        priceBrlCents: null,
        fx: null,
        asOf: null,
        fetchedAt: null,
        source: null,
        delayed: null,
      });
    });
  });

  describe("getQuotes", () => {
    it("devolve um item por ticker pedido; fora do catálogo vem com null", async () => {
      const { service, quotes } = setup(BRAPI_CAPABILITIES.free);
      const response = await service.getQuotes("u", ["PETR4", "NOPE3"], NOW);
      expect(response.marketOpen).toBe(true);
      expect(response.data.map((q) => [q.symbol, q.priceCents])).toEqual([
        ["PETR4", 2500],
        ["NOPE3", null],
      ]);
      // Só o que está no catálogo chega à fonte.
      expect(quotes.getQuotes.mock.calls[0]![0]).toEqual([
        expect.objectContaining({ symbol: "PETR4" }),
      ]);
    });
  });

  describe("getHistory", () => {
    it("no plano free limita a 3 meses e avisa", async () => {
      const { service, data } = setup(BRAPI_CAPABILITIES.free);
      const response = await service.getHistory("u", "PETR4", "1y", NOW);
      expect(response).toMatchObject({ requestedRange: "1y", range: "3mo", limitedByPlan: true });
      expect(data.history).toHaveBeenCalledWith(expect.anything(), "3mo", NOW);
    });

    it("dentro do plano serve a janela pedida", async () => {
      const { service } = setup(BRAPI_CAPABILITIES.pro);
      const response = await service.getHistory("u", "PETR4", "5y", NOW);
      expect(response).toMatchObject({ range: "5y", limitedByPlan: false });
    });

    it("fonte fora sem cópia vira 503 UPSTREAM_UNAVAILABLE", async () => {
      const { service, data } = setup(BRAPI_CAPABILITIES.free);
      data.history.mockRejectedValueOnce(
        new UpstreamError("brapi", "unavailable", 502, "HTTP 502"),
      );
      await expect(service.getHistory("u", "PETR4", "1mo", NOW)).rejects.toMatchObject({
        code: "UPSTREAM_UNAVAILABLE",
      });
    });

    it("ativo fora do catálogo é 404", async () => {
      const { service } = setup(BRAPI_CAPABILITIES.free);
      await expect(service.getHistory("u", "NOPE3", "1mo", NOW)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });
  });

  describe("getAsset", () => {
    it("no free: proventos e balanço null, períodos longos null e dataPlanLimits explica", async () => {
      const { service, data } = setup(BRAPI_CAPABILITIES.free);
      const page = await service.getAsset("u", "PETR4", NOW);

      expect(page.dividends).toBeNull();
      expect(page.corporateEvents).toBeNull();
      expect(page.fundamentals).toBeNull();
      expect(page.dataPlanLimits).toEqual(["dividends", "fundamentals", "long_history"]);
      expect(data.dividends).not.toHaveBeenCalled();
      expect(data.balanceSheet).not.toHaveBeenCalled();
      expect(data.history).toHaveBeenCalledWith(expect.anything(), "3mo", NOW);
    });

    it("no startup: proventos dos últimos 12 meses pela data com, DY e eventos", async () => {
      const { service } = setup(BRAPI_CAPABILITIES.startup);
      const page = await service.getAsset("u", "PETR4", NOW);

      expect(page.dividends!.last12Months.map((item) => item.ratePerShare)).toEqual(["0.2", "0.3"]);
      expect(page.dividends!.totalPerShare).toBe("0.5");
      // 0,50 / 25,00 = 2%.
      expect(page.dividends!.dividendYieldPct).toBe("2.00");
      expect(page.corporateEvents).toHaveLength(1);
      expect(page.fundamentals).toMatchObject({ endDate: "2025-12-31", equityCents: 40 });
      expect(page.dataPlanLimits).toEqual([]);
    });

    it("calcula desempenho por período com CDI e Sharpe", async () => {
      const { service } = setup(BRAPI_CAPABILITIES.startup);
      const page = await service.getAsset("u", "PETR4", NOW);
      const oneYear = page.performance.find((item) => item.period === "1y")!;

      expect(oneYear.from).toBe("2025-10-20");
      expect(oneYear.to).toBe("2026-10-20");
      expect(Number(oneYear.returnPct)).toBeGreaterThan(0);
      // 261 dias úteis de 0,05%: (1,0005^261 − 1) ≈ 13,93%.
      expect(oneYear.cdiPct).toBe("13.94");
      // Retornos de ±~1% ao dia: ≈ 1,05% × √252 ≈ 16,7% ao ano.
      expect(Number(oneYear.volatilityPct)).toBeGreaterThan(15);
      expect(Number(oneYear.volatilityPct)).toBeLessThan(18);
      expect(oneYear.sharpe).toMatch(/^-?\d+\.\d{2}$/);
      expect(page.performance.map((item) => item.period)).toEqual(["1mo", "3mo", "6mo", "1y"]);
    });

    it("FII não tem balanço nem proventos pela rota de ações (sem marcar limite de plano)", async () => {
      const { service, data } = setup(BRAPI_CAPABILITIES.startup, [asset("KNRI11", "fii")]);
      const page = await service.getAsset("u", "KNRI11", NOW);
      expect(page.fundamentals).toBeNull();
      expect(page.dividends).toBeNull();
      expect(page.dataPlanLimits).toEqual([]);
      expect(data.dividends).not.toHaveBeenCalled();
    });

    it("falha de um bloco não derruba a página", async () => {
      const { service, data } = setup(BRAPI_CAPABILITIES.startup);
      data.history.mockRejectedValueOnce(new UpstreamError("brapi", "unavailable", null, "rede"));
      data.dividends.mockRejectedValueOnce(new UpstreamError("brapi", "rate_limited", 429, "429"));
      const page = await service.getAsset("u", "PETR4", NOW);
      expect(page.performance.every((item) => item.returnPct === null)).toBe(true);
      expect(page.dividends).toBeNull();
      expect(page.fundamentals).not.toBeNull();
      expect(page.quote.priceCents).toBe(2500);
    });
  });
});
