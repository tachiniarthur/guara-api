import {
  dayKeyInNewYork,
  isUsSessionOpen,
  isUsTradingDay,
  lastUsSessionClose,
  nextUsSessionOpen,
  usMarketHolidays,
} from "./us-calendar";

describe("calendário dos EUA", () => {
  it("feriados da NYSE de 2026 (página oficial)", () => {
    expect([...usMarketHolidays(2026)].sort()).toEqual([
      "2026-01-01",
      "2026-01-19",
      "2026-02-16",
      "2026-04-03",
      "2026-05-25",
      "2026-06-19",
      "2026-07-03", // 04/07 é sábado: fecha a sexta
      "2026-09-07",
      "2026-11-26",
      "2026-12-25",
    ]);
  });

  it("feriado no domingo vai para a segunda; Ano-Novo no sábado não é compensado", () => {
    const holidays2027 = usMarketHolidays(2027);
    expect(holidays2027.has("2027-07-05")).toBe(true); // 04/07/2027 é domingo
    expect(holidays2027.has("2027-12-24")).toBe(true); // 25/12/2027 é sábado
    expect(holidays2027.has("2027-06-18")).toBe(true); // 19/06/2027 é sábado
    // 01/01/2028 é sábado: nem a sexta 31/12/2027 nem a segunda 03/01/2028 fecham.
    expect(holidays2027.has("2027-12-31")).toBe(false);
    expect(usMarketHolidays(2028).has("2028-01-03")).toBe(false);
    expect(usMarketHolidays(2028).has("2028-01-01")).toBe(false);
  });

  it("dia em Nova York, não em São Paulo", () => {
    // 01h de 10/11 em SP = 22h de 09/11 em NY.
    expect(dayKeyInNewYork("2026-11-10T04:00:00Z")).toBe("2026-11-09");
  });

  it("pregão das 9h30 às 16h de NY, só em dia útil", () => {
    // 09/11/2026 (segunda), NY em UTC-5.
    expect(isUsSessionOpen("2026-11-09T14:29:59Z")).toBe(false);
    expect(isUsSessionOpen("2026-11-09T14:30:00Z")).toBe(true);
    expect(isUsSessionOpen("2026-11-09T20:59:59Z")).toBe(true);
    expect(isUsSessionOpen("2026-11-09T21:00:00Z")).toBe(false);
    // Horário de verão (julho, UTC-4).
    expect(isUsSessionOpen("2026-07-06T13:30:00Z")).toBe(true);
    // Sábado e feriado (Ação de Graças).
    expect(isUsTradingDay("2026-11-07T15:00:00Z")).toBe(false);
    expect(isUsSessionOpen("2026-11-26T15:00:00Z")).toBe(false);
  });

  it("próxima abertura pula fim de semana e feriado", () => {
    // Sexta 06/11 depois do fechamento → segunda 09/11, 9h30.
    expect(nextUsSessionOpen("2026-11-06T22:00:00Z")).toEqual(new Date("2026-11-09T14:30:00Z"));
    // Quarta 25/11 depois do fechamento → sexta 27/11 (quinta é Ação de Graças).
    expect(nextUsSessionOpen("2026-11-25T22:00:00Z")).toEqual(new Date("2026-11-27T14:30:00Z"));
  });

  it("último fechamento: o do dia, se já fechou; senão o pregão anterior", () => {
    expect(lastUsSessionClose("2026-11-09T21:00:00Z")).toEqual(new Date("2026-11-09T21:00:00Z"));
    expect(lastUsSessionClose("2026-11-09T15:00:00Z")).toEqual(new Date("2026-11-06T21:00:00Z"));
    expect(lastUsSessionClose("2026-11-08T12:00:00Z")).toEqual(new Date("2026-11-06T21:00:00Z"));
  });
});
