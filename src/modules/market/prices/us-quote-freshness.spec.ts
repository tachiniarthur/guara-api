import { isUsQuoteFresh } from "./us-quote-freshness";

const at = (iso: string) => new Date(iso);

describe("isUsQuoteFresh", () => {
  it("pregão aberto: 15 minutos", () => {
    const now = at("2026-11-09T16:00:00Z"); // 11h em NY
    expect(isUsQuoteFresh(at("2026-11-09T15:46:00Z"), now)).toBe(true);
    expect(isUsQuoteFresh(at("2026-11-09T15:45:00Z"), now)).toBe(false);
  });

  it("depois do fechamento: uma busca depois das 16h05 de NY vale até a próxima abertura", () => {
    const night = at("2026-11-10T02:00:00Z"); // 21h de 09/11 em NY
    expect(isUsQuoteFresh(at("2026-11-09T20:50:00Z"), night)).toBe(false); // antes do fechamento
    expect(isUsQuoteFresh(at("2026-11-09T21:05:00Z"), night)).toBe(true);
    expect(isUsQuoteFresh(at("2026-11-09T21:05:00Z"), at("2026-11-10T14:29:00Z"))).toBe(true);
    // Abriu de novo: volta a valer 15 minutos.
    expect(isUsQuoteFresh(at("2026-11-09T21:05:00Z"), at("2026-11-10T14:30:00Z"))).toBe(false);
  });

  it("dentro da folga do fechamento, segue os 15 minutos", () => {
    const now = at("2026-11-09T21:02:00Z");
    expect(isUsQuoteFresh(at("2026-11-09T20:55:00Z"), now)).toBe(true);
    expect(isUsQuoteFresh(at("2026-11-09T20:40:00Z"), now)).toBe(false);
  });

  it("fim de semana: o preço buscado depois do fechamento de sexta vale até segunda", () => {
    const sunday = at("2026-11-08T18:00:00Z");
    expect(isUsQuoteFresh(at("2026-11-06T22:00:00Z"), sunday)).toBe(true);
    expect(isUsQuoteFresh(at("2026-11-06T20:00:00Z"), sunday)).toBe(false);
  });
});
