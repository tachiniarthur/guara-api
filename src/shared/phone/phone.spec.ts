import { isValidBrMobile } from "./phone";

describe("isValidBrMobile", () => {
  it("aceita celular com DDD em uso", () => {
    expect(isValidBrMobile("+5511987654321")).toBe(true);
    expect(isValidBrMobile("+5599912345678")).toBe(true);
  });

  it("recusa fixo, DDD inexistente, máscara e outro país", () => {
    expect(isValidBrMobile("+551133334444")).toBe(false);
    expect(isValidBrMobile("+5520987654321")).toBe(false);
    expect(isValidBrMobile("(11) 98765-4321")).toBe(false);
    expect(isValidBrMobile("+14155552671")).toBe(false);
  });
});
