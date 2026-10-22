import { alertDistance, isAlertConditionMet } from "./conditions";

describe("alertas de preço", () => {
  it("compra: dispara quando o preço cai até o alvo (inclusive)", () => {
    expect(isAlertConditionMet("buy", 2899, 2900)).toBe(true);
    expect(isAlertConditionMet("buy", 2900, 2900)).toBe(true);
    expect(isAlertConditionMet("buy", 2901, 2900)).toBe(false);
  });

  it("venda: dispara quando o preço sobe até o alvo (inclusive)", () => {
    expect(isAlertConditionMet("sell", 3101, 3100)).toBe(true);
    expect(isAlertConditionMet("sell", 3100, 3100)).toBe(true);
    expect(isAlertConditionMet("sell", 3099, 3100)).toBe(false);
  });

  it("distância com sinal, em centavos e em % do preço atual", () => {
    expect(alertDistance(5800, 5000)).toEqual({ distanceCents: -800, distancePct: "-13.79" });
    expect(alertDistance(5800, 6380)).toEqual({ distanceCents: 580, distancePct: "10.00" });
    expect(alertDistance(null, 5000)).toBeNull();
    expect(alertDistance(0, 5000)).toBeNull();
  });
});
