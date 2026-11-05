import { MarketJobsService, annualizeDailyRate } from "./market-jobs.service";

describe("annualizeDailyRate", () => {
  it("CDI ao ano a partir do diário, pela convenção de 252 dias úteis", () => {
    // 0,050788% ao dia é o CDI de out/2026; o Banco Central publicava 13,65% ao ano.
    expect(annualizeDailyRate("0.050788")).toBe("13.65");
    expect(annualizeDailyRate("0.054267")).toBe("14.65");
    expect(annualizeDailyRate("0")).toBe("0.00");
  });
});

describe("MarketJobsService sem macro no plano da Brapi", () => {
  // Plano gratuito: não há `/v2/macro`. As taxas salvas ficam como estão e o job não falha.
  const brapi = { plan: "free", capabilities: { macro: false }, getMacroSeries: jest.fn() };
  const unused = {} as never;
  const jobs = new MarketJobsService(unused, unused, brapi as never, unused, unused);

  it("não busca nem falha, e não pede sincronização", async () => {
    await expect(jobs.syncReferenceRates(new Date("2026-11-05T12:00:00Z"))).resolves.toEqual({
      updated: [],
      failed: ["cdi", "selic_target", "ipca_12m"],
    });
    await expect(jobs.referenceRatesNeedSync()).resolves.toBe(false);
    expect(brapi.getMacroSeries).not.toHaveBeenCalled();
  });
});
