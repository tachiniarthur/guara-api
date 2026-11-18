import { type DuplicateCandidate, comparableName, findDuplicatePairs } from "./duplicates";

const base: DuplicateCandidate = {
  id: "m1",
  source: "manual",
  instrumentType: "treasury",
  name: "Tesouro Selic 2029",
  symbol: null,
  micCode: null,
  issuer: null,
  maturesOn: null,
  keptSeparate: false,
};
const of = (patch: Partial<DuplicateCandidate>): DuplicateCandidate => ({
  ...base,
  id: "o1",
  source: "malvo",
  ...patch,
});

describe("posição duplicada", () => {
  it("nome comparável ignora acento, caixa e pontuação", () => {
    expect(comparableName("  Tesouro  SELIC-2029 ")).toBe("tesouroselic2029");
    expect(comparableName("Ações Itaú S.A.")).toBe(comparableName("acoes itau sa"));
  });

  it("renda fixa: mesmo tipo e mesmo nome", () => {
    expect(findDuplicatePairs([base, of({ name: "TESOURO SELIC 2029" })])).toEqual([
      { manualId: "m1", openFinanceId: "o1" },
    ]);
    expect(findDuplicatePairs([base, of({ instrumentType: "cdb" })])).toEqual([]);
  });

  it("renda fixa: mesmo emissor e vencimento, mesmo com nomes diferentes", () => {
    const manual = {
      ...base,
      name: "CDB do banco",
      issuer: "Banco X S.A.",
      maturesOn: "2028-05-02",
    };
    const pair = of({ name: "CDB 110% CDI", issuer: "banco x sa", maturesOn: "2028-05-02" });
    expect(findDuplicatePairs([manual, pair])).toHaveLength(1);
    expect(findDuplicatePairs([manual, { ...pair, maturesOn: "2029-05-02" }])).toEqual([]);
  });

  it("com ticker: mesmo ticker e mesma bolsa; o nome não importa", () => {
    const manual = { ...base, instrumentType: "stock", name: "Petrobras", symbol: "PETR4" };
    const listed = { instrumentType: "stock", symbol: "PETR4" };
    expect(
      findDuplicatePairs([manual, of({ ...listed, name: "PETROBRAS PN", symbol: "petr4" })]),
    ).toHaveLength(1);
    expect(findDuplicatePairs([manual, of({ ...listed, symbol: "PETR3" })])).toEqual([]);
    expect(findDuplicatePairs([manual, of({ ...listed, micCode: "XNAS" })])).toEqual([]);
    expect(findDuplicatePairs([manual, of({ ...listed, symbol: null })])).toEqual([]);
  });

  it("dois manuais ou dois do Open Finance não são duplicidade; mantido separado para de avisar", () => {
    expect(findDuplicatePairs([base, { ...base, id: "m2" }])).toEqual([]);
    expect(findDuplicatePairs([of({}), of({ id: "o2" })])).toEqual([]);
    expect(findDuplicatePairs([{ ...base, keptSeparate: true }, of({})])).toEqual([]);
  });
});
