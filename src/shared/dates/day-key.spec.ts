import { addDaysToDayKey, addMonthsToDayKey } from "./day-key";

describe("day-key", () => {
  it("soma e subtrai dias atravessando mês e ano", () => {
    expect(addDaysToDayKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToDayKey("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("soma meses usando o último dia quando o dia não existe", () => {
    expect(addMonthsToDayKey("2026-10-20", -1)).toBe("2026-09-20");
    expect(addMonthsToDayKey("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonthsToDayKey("2028-03-31", -1)).toBe("2028-02-29");
    expect(addMonthsToDayKey("2026-10-20", -12)).toBe("2025-10-20");
  });

  it("recusa formato inválido", () => {
    expect(() => addDaysToDayKey("20/10/2026", 1)).toThrow(RangeError);
  });
});
