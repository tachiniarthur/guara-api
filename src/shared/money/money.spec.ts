import { assertCents, formatBRL, formatMoney, isCents } from "./money";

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
