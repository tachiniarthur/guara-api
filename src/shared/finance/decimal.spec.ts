import { toFixedText, toPercentString } from "./decimal";

describe("texto de decimais", () => {
  it("negativo que arredonda para zero sai sem sinal", () => {
    expect(toPercentString(-0.00001)).toBe("0.00");
    expect(toFixedText("-0.004", 2)).toBe("0.00");
  });

  it("arredonda meio para o par e mantém as casas", () => {
    expect(toFixedText("0.125", 2)).toBe("0.12");
    expect(toFixedText(-1.5, 2)).toBe("-1.50");
  });
});
