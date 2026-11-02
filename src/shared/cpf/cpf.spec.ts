import { isValidCpf, maskCpf, onlyDigits } from "./cpf";

describe("cpf", () => {
  it.each(["52998224725", "11144477735", "39053344705"])("aceita o CPF válido %s", (cpf) => {
    expect(isValidCpf(cpf)).toBe(true);
  });

  it.each([
    ["dígito verificador errado", "52998224726"],
    ["todos iguais", "11111111111"],
    ["zeros", "00000000000"],
    ["curto", "5299822472"],
    ["longo", "529982247255"],
    ["com máscara", "529.982.247-25"],
    ["letras", "5299822472a"],
    ["vazio", ""],
  ])("recusa: %s", (_name, cpf) => {
    expect(isValidCpf(cpf)).toBe(false);
  });

  it("tira a máscara", () => {
    expect(onlyDigits("529.982.247-25")).toBe("52998224725");
  });

  it("mascara mostrando só o miolo", () => {
    expect(maskCpf("52998224725")).toBe("***.982.247-**");
  });
});
