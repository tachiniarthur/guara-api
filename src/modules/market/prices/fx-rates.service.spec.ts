import {
  BRAPI_CAPABILITIES,
  type BrapiClient,
  type BrapiCurrencyQuote,
  type BrapiRatePoint,
  UpstreamError,
} from "@/integrations";
import { FxRatesService } from "./fx-rates.service";
import { memoryPrices } from "./testing";

const NOW = new Date("2026-11-09T16:00:00Z"); // 13h de segunda, 09/11, em SP

const HISTORY: BrapiRatePoint[] = [
  { date: "2026-10-30", value: "5.3912" },
  { date: "2026-11-03", value: "5.4105" },
  { date: "2026-11-04", value: "5.3998" },
  { date: "2026-11-05", value: "5.3807" },
  { date: "2026-11-06", value: "5.3742" },
];

function setup(plan: "free" | "startup" = "startup") {
  const prices = memoryPrices();
  const brapi = {
    capabilities: BRAPI_CAPABILITIES[plan],
    getCurrencyQuotes: jest.fn((): Promise<BrapiCurrencyQuote[]> =>
      Promise.resolve([
        { pair: "USD-BRL", bid: "5.387", quotedAt: new Date("2026-11-09T15:57:00Z") },
      ]),
    ),
    getCurrencyHistory: jest.fn((_pair: string, from: string, to: string) =>
      Promise.resolve(HISTORY.filter((point) => point.date >= from && point.date <= to)),
    ),
  };
  const fx = new FxRatesService(
    prices.serviceDb,
    prices.repository,
    brapi as unknown as BrapiClient,
  );
  return { ...prices, brapi, fx };
}

describe("FxRatesService", () => {
  describe("current", () => {
    it("busca a cotação do momento, grava e reaproveita por meia hora", async () => {
      const { fx, brapi } = setup();
      const rate = await fx.current("USD-BRL", NOW);
      expect(rate).toEqual({
        pair: "USD-BRL",
        rate: "5.387",
        date: "2026-11-09",
        kind: "spot",
        quotedAt: new Date("2026-11-09T15:57:00Z"),
      });
      await fx.current("USD-BRL", new Date(NOW.getTime() + 29 * 60_000));
      expect(brapi.getCurrencyQuotes).toHaveBeenCalledTimes(1);
      await fx.current("USD-BRL", new Date(NOW.getTime() + 31 * 60_000));
      expect(brapi.getCurrencyQuotes).toHaveBeenCalledTimes(2);
    });

    it("fonte fora do ar: devolve o último salvo, com a data dele", async () => {
      const { fx, brapi } = setup();
      await fx.current("USD-BRL", NOW);
      brapi.getCurrencyQuotes.mockRejectedValueOnce(
        new UpstreamError("brapi", "unavailable", 503, "HTTP 503"),
      );
      const later = new Date("2026-11-10T16:00:00Z");
      await expect(fx.current("USD-BRL", later)).resolves.toMatchObject({
        rate: "5.387",
        date: "2026-11-09",
      });
    });

    it("plano sem câmbio e nada salvo: null (nunca inventa)", async () => {
      const { fx, brapi } = setup("free");
      await expect(fx.current("USD-BRL", NOW)).resolves.toBeNull();
      expect(brapi.getCurrencyQuotes).not.toHaveBeenCalled();
    });
  });

  describe("on", () => {
    it("fechamento PTAX do dia pedido", async () => {
      const { fx, brapi } = setup();
      await expect(fx.on("USD-BRL", "2026-11-04", NOW)).resolves.toEqual({
        pair: "USD-BRL",
        rate: "5.3998",
        date: "2026-11-04",
        kind: "close",
        quotedAt: null,
      });
      expect(brapi.getCurrencyHistory).toHaveBeenCalledWith("USD-BRL", "2026-10-25", "2026-11-04");
      // A série ficou salva: outro dia da janela não busca de novo.
      await fx.on("USD-BRL", "2026-11-03", NOW);
      expect(brapi.getCurrencyHistory).toHaveBeenCalledTimes(1);
    });

    it("feriado (02/11) e fim de semana usam o último dia útil antes", async () => {
      const { fx, brapi } = setup();
      await expect(fx.on("USD-BRL", "2026-11-02", NOW)).resolves.toMatchObject({
        rate: "5.3912",
        date: "2026-10-30",
      });
      await expect(fx.on("USD-BRL", "2026-11-08", NOW)).resolves.toMatchObject({
        rate: "5.3742",
        date: "2026-11-06",
      });
      // Já foi buscado depois do dia: não busca de novo.
      await fx.on("USD-BRL", "2026-11-02", NOW);
      expect(brapi.getCurrencyHistory).toHaveBeenCalledTimes(2);
    });

    it("hoje usa a cotação do momento (o PTAX do dia ainda não fechou)", async () => {
      const { fx, brapi } = setup();
      await expect(fx.on("USD-BRL", "2026-11-09", NOW)).resolves.toMatchObject({
        kind: "spot",
        rate: "5.387",
      });
      expect(brapi.getCurrencyHistory).not.toHaveBeenCalled();
    });

    it("fonte fora do ar e nada salvo: null", async () => {
      const { fx, brapi } = setup();
      brapi.getCurrencyHistory.mockRejectedValueOnce(
        new UpstreamError("brapi", "unavailable", null, "falha de rede"),
      );
      await expect(fx.on("USD-BRL", "2026-11-04", NOW)).resolves.toBeNull();
    });

    it("plano sem câmbio: só o que já estiver salvo", async () => {
      const { fx, brapi } = setup("free");
      await expect(fx.on("USD-BRL", "2026-11-04", NOW)).resolves.toBeNull();
      expect(brapi.getCurrencyHistory).not.toHaveBeenCalled();
    });
  });
});
