import {
  b3Holidays,
  b3SessionWindow,
  dayKeyInSaoPaulo,
  easterSunday,
  isB3SessionOpen,
  isB3TradingDay,
  isUsDaylightSavingTime,
  nextB3SessionOpen,
} from "./b3-calendar";

/** Horário de SP (UTC-3, sem horário de verão no Brasil) como instante UTC. */
const sp = (isoLocal: string) => new Date(`${isoLocal}-03:00`);

describe("calendário da B3", () => {
  it("calcula a Páscoa", () => {
    expect(easterSunday(2026)).toEqual({ month: 4, day: 5 });
    expect(easterSunday(2027)).toEqual({ month: 3, day: 28 });
    expect(easterSunday(2025)).toEqual({ month: 4, day: 20 });
  });

  it("inclui feriados fixos e móveis", () => {
    const h2026 = b3Holidays(2026);
    for (const day of ["2026-02-16", "2026-02-17", "2026-04-03", "2026-06-04", "2026-11-20"]) {
      expect(h2026.has(day)).toBe(true);
    }
    const h2027 = b3Holidays(2027);
    for (const day of ["2027-02-08", "2027-02-09", "2027-03-26", "2027-05-27", "2027-12-24"]) {
      expect(h2027.has(day)).toBe(true);
    }
    expect(h2026.has("2026-10-20")).toBe(false);
  });

  it("dia de pregão exclui fim de semana e feriado", () => {
    expect(isB3TradingDay(sp("2026-10-20T12:00:00"))).toBe(true);
    expect(isB3TradingDay(sp("2026-10-24T12:00:00"))).toBe(false); // sábado
    expect(isB3TradingDay(sp("2026-11-20T12:00:00"))).toBe(false); // Consciência Negra
    // 23h30 de SP ainda é o mesmo dia, mesmo já sendo o dia seguinte em UTC.
    expect(dayKeyInSaoPaulo(sp("2026-10-23T23:30:00"))).toBe("2026-10-23");
  });

  it("acompanha o horário de verão dos EUA", () => {
    expect(isUsDaylightSavingTime(sp("2026-03-06T12:00:00"))).toBe(false);
    expect(isUsDaylightSavingTime(sp("2026-03-09T12:00:00"))).toBe(true);
    expect(isUsDaylightSavingTime(sp("2026-10-30T12:00:00"))).toBe(true);
    expect(isUsDaylightSavingTime(sp("2026-11-02T12:00:00"))).toBe(false);
  });

  it("pregão das 10h às 17h no horário de verão dos EUA", () => {
    expect(b3SessionWindow(sp("2026-10-20T08:00:00"))).toEqual({
      opensAt: sp("2026-10-20T10:00:00"),
      closesAt: sp("2026-10-20T17:00:00"),
    });
    expect(isB3SessionOpen(sp("2026-10-20T09:59:59"))).toBe(false);
    expect(isB3SessionOpen(sp("2026-10-20T10:00:00"))).toBe(true);
    expect(isB3SessionOpen(sp("2026-10-20T16:59:00"))).toBe(true);
    expect(isB3SessionOpen(sp("2026-10-20T17:00:00"))).toBe(false);
  });

  it("pregão das 10h às 18h fora do horário de verão dos EUA", () => {
    expect(isB3SessionOpen(sp("2026-11-03T17:30:00"))).toBe(true);
    expect(isB3SessionOpen(sp("2026-11-03T18:00:00"))).toBe(false);
    expect(isB3SessionOpen(sp("2026-11-20T12:00:00"))).toBe(false);
  });

  it("próxima abertura pula fim de semana e feriado", () => {
    expect(nextB3SessionOpen(sp("2026-10-20T08:00:00"))).toEqual(sp("2026-10-20T10:00:00"));
    expect(nextB3SessionOpen(sp("2026-10-23T18:00:00"))).toEqual(sp("2026-10-26T10:00:00"));
    expect(nextB3SessionOpen(sp("2026-11-19T19:00:00"))).toEqual(sp("2026-11-23T10:00:00"));
    expect(nextB3SessionOpen(sp("2026-10-20T10:00:00"))).toEqual(sp("2026-10-21T10:00:00"));
  });
});
