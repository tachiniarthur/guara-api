import { isQuoteWindow, marketDataTtlSeconds } from "./market-ttl";

const HALF_HOUR = 30 * 60;
// Outubro de 2026: horário de verão dos EUA ainda vale, pregão das 10h às 17h (UTC−3).
const at = (iso: string) => new Date(iso);

describe("marketDataTtlSeconds", () => {
  it("com o pregão aberto usa o intervalo de atualização do plano", () => {
    expect(marketDataTtlSeconds(at("2026-10-20T14:00:00Z"), HALF_HOUR)).toBe(HALF_HOUR);
  });

  it("logo depois do fechamento faz mais um ciclo", () => {
    // 17h10 em SP: 10 min depois do fechamento.
    expect(marketDataTtlSeconds(at("2026-10-20T20:10:00Z"), HALF_HOUR)).toBe(HALF_HOUR);
  });

  it("à noite guarda até a abertura do dia seguinte", () => {
    // 21h em SP → 10h do dia seguinte = 13 h.
    expect(marketDataTtlSeconds(at("2026-10-21T00:00:00Z"), HALF_HOUR)).toBe(13 * 3600);
  });

  it("no fim de semana limita a 24 h", () => {
    expect(marketDataTtlSeconds(at("2026-10-24T15:00:00Z"), HALF_HOUR)).toBe(24 * 3600);
  });

  it("antes da abertura nunca fica abaixo de 60 s", () => {
    // 9h59m50s em SP.
    expect(marketDataTtlSeconds(at("2026-10-20T12:59:50Z"), HALF_HOUR)).toBe(60);
  });

  it("isQuoteWindow acompanha o pregão e o ciclo pós-fechamento", () => {
    expect(isQuoteWindow(at("2026-10-20T14:00:00Z"), HALF_HOUR)).toBe(true);
    expect(isQuoteWindow(at("2026-10-20T20:10:00Z"), HALF_HOUR)).toBe(true);
    expect(isQuoteWindow(at("2026-10-21T00:00:00Z"), HALF_HOUR)).toBe(false);
  });
});
