import {
  MoneyError,
  assertCents,
  formatBRL,
  formatMoney,
  isCents,
  parseDecimalToCents,
  sumCents,
} from "./money";

describe("parseDecimalToCents", () => {
  it.each([
    ["1234,56", 123456],
    ["1234.56", 123456],
    ["1234", 123400],
    ["1234,5", 123450],
    ["0,01", 1],
    ["0.10", 10],
    ["0", 0],
    ["1.234,56", 123456],
    ["1,234.56", 123456],
    ["1.234.567,89", 123456789],
    ["  12,30 ", 1230],
    ["+5,00", 500],
  ])("converte %p em %p centavos", (input, expected) => {
    expect(parseDecimalToCents(input)).toBe(expected);
  });

  it.each([
    ["-1234,56", -123456],
    ["-0,01", -1],
    ["-1.234,56", -123456],
  ])("aceita negativo %p", (input, expected) => {
    expect(parseDecimalToCents(input)).toBe(expected);
  });

  it("não sofre erro de float (0,1 + 0,2)", () => {
    expect(sumCents(parseDecimalToCents("0,1"), parseDecimalToCents("0,2"))).toBe(30);
    expect(parseDecimalToCents("1.15")).toBe(115); // 1.15 * 100 em float dá 114.99999999999999
    expect(parseDecimalToCents("4.35")).toBe(435); // 4.35 * 100 em float dá 434.99999999999994
  });

  it("devolve 0 e não -0 para zero negativo", () => {
    expect(Object.is(parseDecimalToCents("-0,00"), 0)).toBe(true);
  });

  it.each(["", "abc", "12,345", "1.234", "1,2,3", "12.3.4", "R$ 10", "1e3", "--1", "10,"])(
    "rejeita %p",
    (input) => {
      expect(() => parseDecimalToCents(input)).toThrow(MoneyError);
    },
  );

  it("rejeita valores fora do intervalo seguro", () => {
    expect(() => parseDecimalToCents("90071992547409,92")).toThrow(MoneyError);
  });
});

describe("sumCents", () => {
  it("soma positivos e negativos", () => {
    expect(sumCents(1000, -250, 1)).toBe(751);
    expect(sumCents(-100, -200)).toBe(-300);
    expect(sumCents()).toBe(0);
  });

  it("rejeita não inteiros", () => {
    expect(() => sumCents(100, 0.5)).toThrow(MoneyError);
    expect(() => sumCents(Number.NaN)).toThrow(MoneyError);
  });

  it("detecta estouro do inteiro seguro", () => {
    expect(() => sumCents(Number.MAX_SAFE_INTEGER, 1)).toThrow(MoneyError);
    expect(() => sumCents(Number.MIN_SAFE_INTEGER, -1)).toThrow(MoneyError);
  });
});

describe("isCents / assertCents", () => {
  it("aceita só inteiros seguros", () => {
    expect(isCents(0)).toBe(true);
    expect(isCents(-5)).toBe(true);
    expect(isCents(1.5)).toBe(false);
    expect(isCents("100")).toBe(false);
    expect(isCents(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
    expect(() => assertCents(1.1, "amount")).toThrow("amount precisa ser um inteiro de centavos");
  });
});

describe("formatBRL", () => {
  it.each([
    [0, "R$ 0,00"],
    [5, "R$ 0,05"],
    [2850, "R$ 28,50"],
    [123456789, "R$ 1.234.567,89"],
    [-1050, "-R$ 10,50"],
  ])("%i centavos → %s", (cents, text) => {
    expect(formatBRL(cents)).toBe(text);
  });
});

describe("formatMoney", () => {
  it("dólar com US$ no formato brasileiro; outras moedas pelo código", () => {
    expect(formatMoney(35079, "USD")).toBe("US$ 350,79");
    expect(formatMoney(123456789, "USD")).toBe("US$ 1.234.567,89");
    expect(formatMoney(-1050, "BRL")).toBe("-R$ 10,50");
    expect(formatMoney(1000, "EUR")).toBe("EUR 10,00");
  });
});
