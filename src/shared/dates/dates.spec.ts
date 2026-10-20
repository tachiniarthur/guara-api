import {
  endOfDayInSaoPaulo,
  endOfMonthInSaoPaulo,
  monthKeyInSaoPaulo,
  monthRangeInSaoPaulo,
  startOfDayInSaoPaulo,
  startOfMonthInSaoPaulo,
} from "./dates";

const iso = (date: Date) => date.toISOString();

describe("dates (America/Sao_Paulo)", () => {
  it("início e fim do dia em SP (UTC-3)", () => {
    const at = new Date("2026-10-19T15:00:00Z");
    expect(iso(startOfDayInSaoPaulo(at))).toBe("2026-10-19T03:00:00.000Z");
    expect(iso(endOfDayInSaoPaulo(at))).toBe("2026-10-20T02:59:59.999Z");
  });

  it("virada de mês: 02:00 UTC do dia 1 ainda é o último dia do mês anterior em SP", () => {
    const at = new Date("2026-11-01T02:00:00Z"); // 31/10 23:00 em SP
    expect(monthKeyInSaoPaulo(at)).toBe("2026-10");
    expect(iso(startOfMonthInSaoPaulo(at))).toBe("2026-10-01T03:00:00.000Z");
    expect(iso(endOfMonthInSaoPaulo(at))).toBe("2026-11-01T02:59:59.999Z");
    expect(iso(startOfDayInSaoPaulo(at))).toBe("2026-10-31T03:00:00.000Z");
  });

  it("virada de mês: 03:00 UTC do dia 1 já é o mês novo em SP", () => {
    const at = new Date("2026-11-01T03:00:00Z");
    expect(monthKeyInSaoPaulo(at)).toBe("2026-11");
    expect(iso(startOfMonthInSaoPaulo(at))).toBe("2026-11-01T03:00:00.000Z");
  });

  it("virada de ano", () => {
    const at = new Date("2027-01-01T01:30:00Z"); // 31/12/2026 22:30 em SP
    expect(monthKeyInSaoPaulo(at)).toBe("2026-12");
    expect(iso(endOfMonthInSaoPaulo(at))).toBe("2027-01-01T02:59:59.999Z");
  });

  it("fevereiro em ano bissexto termina no dia 29", () => {
    const at = new Date("2028-02-10T12:00:00Z");
    expect(iso(endOfMonthInSaoPaulo(at))).toBe("2028-03-01T02:59:59.999Z");
    expect(iso(endOfDayInSaoPaulo(new Date("2028-02-29T12:00:00Z")))).toBe(
      "2028-03-01T02:59:59.999Z",
    );
  });

  it("fevereiro em ano não bissexto termina no dia 28", () => {
    expect(iso(endOfMonthInSaoPaulo(new Date("2027-02-10T12:00:00Z")))).toBe(
      "2027-03-01T02:59:59.999Z",
    );
  });

  it("respeita o horário de verão histórico (UTC-2 em jan/2019)", () => {
    const at = new Date("2019-01-15T12:00:00Z");
    expect(iso(startOfMonthInSaoPaulo(at))).toBe("2019-01-01T02:00:00.000Z");
    expect(iso(startOfDayInSaoPaulo(at))).toBe("2019-01-15T02:00:00.000Z");
  });

  it("intervalo semiaberto do mês", () => {
    const { start, end } = monthRangeInSaoPaulo("2026-02-15T12:00:00Z");
    expect(iso(start)).toBe("2026-02-01T03:00:00.000Z");
    expect(iso(end)).toBe("2026-03-01T03:00:00.000Z");
  });

  it("não depende do fuso do processo", () => {
    expect(process.env.TZ).not.toBe("America/Sao_Paulo");
    expect(iso(startOfMonthInSaoPaulo(0))).toBe("1969-12-01T03:00:00.000Z");
  });

  it("rejeita data inválida", () => {
    expect(() => startOfDayInSaoPaulo("não é data")).toThrow(RangeError);
  });
});
