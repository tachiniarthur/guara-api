import { toBrlCents } from "./convert";

const fx = { pair: "USD-BRL" as const, rate: "5.387" };

describe("toBrlCents", () => {
  it("dólar × câmbio, arredondando só no fim", () => {
    // 350,79 × 5,387 = 1.889,70573 → R$ 1.889,71
    expect(toBrlCents("350.79", "USD", fx)).toBe(188971);
    // 0,5 centavo exato arredonda para o par: 1 × 0,125 = 0,125 → 0,12
    expect(toBrlCents("1", "USD", { pair: "USD-BRL", rate: "0.125" })).toBe(12);
    expect(toBrlCents("1", "USD", { pair: "USD-BRL", rate: "0.135" })).toBe(14);
  });

  it("muitas casas sem erro de float", () => {
    // 0,1 + 0,2 não vira 0,30000000000000004: 0,3 × 10 = 3,00
    expect(toBrlCents("0.3", "USD", { pair: "USD-BRL", rate: "10" })).toBe(300);
    expect(toBrlCents("715.33", "USD", { pair: "USD-BRL", rate: "5.38765432" })).toBe(385395);
  });

  it("real passa direto; sem câmbio, câmbio de outro par ou sem preço: null", () => {
    expect(toBrlCents("58.00", "BRL", null)).toBe(5800);
    expect(toBrlCents("350.79", "USD", null)).toBeNull();
    expect(toBrlCents("350.79", "EUR", fx)).toBeNull();
    expect(toBrlCents(null, "USD", fx)).toBeNull();
  });
});
