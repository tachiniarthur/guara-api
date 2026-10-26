import { CONSENT_WARNING_DAYS, consentState, daysUntil } from "./consent";

const NOW = new Date("2026-10-26T12:00:00Z"); // 09h em São Paulo

describe("consentState", () => {
  it("ativo até 8 dias antes; expiring nos 7 dias; expired no instante do vencimento", () => {
    expect(consentState(new Date("2026-11-03T15:00:00Z"), NOW)).toBe("active");
    expect(consentState(new Date("2026-11-02T15:00:00Z"), NOW)).toBe("expiring");
    expect(consentState(new Date("2026-10-26T12:00:01Z"), NOW)).toBe("expiring");
    expect(consentState(new Date("2026-10-26T12:00:00Z"), NOW)).toBe("expired");
    expect(consentState(new Date("2026-10-01T00:00:00Z"), NOW)).toBe("expired");
    expect(CONSENT_WARNING_DAYS).toBe(7);
  });
});

describe("daysUntil", () => {
  it("conta dias de calendário em São Paulo, não 24 h", () => {
    // 02h UTC do dia 27 ainda é dia 26 em São Paulo.
    expect(daysUntil(new Date("2026-10-27T02:00:00Z"), NOW)).toBe(0);
    expect(daysUntil(new Date("2026-10-27T03:00:00Z"), NOW)).toBe(1);
    expect(daysUntil(new Date("2026-11-02T15:00:00Z"), NOW)).toBe(7);
    expect(daysUntil(new Date("2026-10-20T15:00:00Z"), NOW)).toBe(-6);
  });
});
