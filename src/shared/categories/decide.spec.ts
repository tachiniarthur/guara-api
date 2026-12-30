import {
  type CategoryRuleForMatch,
  type TransactionForCategory,
  decideCategory,
  sortRules,
} from "./decide";
import { containsWords, normalizeText } from "./normalize";

const KNOWN = new Set([
  "food",
  "restaurants",
  "groceries",
  "transport",
  "subscriptions",
  "salary",
  "transfers",
  "health",
]);

const tx = (overrides: Partial<TransactionForCategory> = {}): TransactionForCategory => ({
  description: "COMPRA CARTAO",
  merchantKey: null,
  providerCategory: null,
  accountId: "acc-1",
  amountCents: 5_000,
  direction: "debit",
  ...overrides,
});

const rule = (overrides: Partial<CategoryRuleForMatch>): CategoryRuleForMatch => ({
  id: "r1",
  categoryId: "food",
  matchType: "description",
  pattern: "x",
  accountId: null,
  minAmountCents: null,
  maxAmountCents: null,
  ...overrides,
});

describe("normalizeText e containsWords", () => {
  it("tira acento, caixa e pontuação", () => {
    expect(normalizeText("  LOJA  Açaí*SP ")).toBe("loja acai sp");
    expect(normalizeText("PÃO DE AÇÚCAR")).toBe("pao de acucar");
  });

  it("casa palavra inteira, nunca pedaço", () => {
    expect(containsWords("pagto oi fibra", "oi")).toBe(true);
    expect(containsWords("oito reais", "oi")).toBe(false);
    expect(containsWords("pao de acucar 123", "pao de acucar")).toBe(true);
    expect(containsWords("qualquer", "")).toBe(false);
  });
});

describe("decideCategory", () => {
  it("regra do usuário vence provedor e palavra-chave", () => {
    const decision = decideCategory(
      tx({ description: "UBER *TRIP", providerCategory: "Transporte" }),
      [rule({ id: "r9", categoryId: "food", pattern: "uber" })],
      KNOWN,
    );
    expect(decision).toEqual({ categoryId: "food", source: "rule", ruleId: "r9" });
  });

  it("regra por estabelecimento compara o merchantKey inteiro, normalizado", () => {
    const merchant = rule({ matchType: "merchant", pattern: "padaria do ze" });
    expect(decideCategory(tx({ merchantKey: "Padaria do Zé" }), [merchant], KNOWN)).toMatchObject({
      source: "rule",
    });
    expect(decideCategory(tx({ merchantKey: "Padaria do Zé 2" }), [merchant], KNOWN)).toBeNull();
  });

  it("regra respeita conta e faixa de valor", () => {
    const scoped = rule({
      pattern: "compra",
      accountId: "acc-2",
      minAmountCents: 1_000,
      maxAmountCents: 9_000,
    });
    expect(decideCategory(tx(), [scoped], KNOWN)).toBeNull();
    expect(decideCategory(tx({ accountId: "acc-2" }), [scoped], KNOWN)).toMatchObject({
      source: "rule",
    });
    expect(
      decideCategory(tx({ accountId: "acc-2", amountCents: 9_001 }), [scoped], KNOWN),
    ).toBeNull();
  });

  it("ordem das regras: conta, estabelecimento e padrão mais longo primeiro", () => {
    const general = rule({ id: "a", categoryId: "food", pattern: "compra" });
    const longer = rule({ id: "b", categoryId: "groceries", pattern: "compra cartao" });
    const account = rule({ id: "c", categoryId: "health", pattern: "compra", accountId: "acc-1" });
    const sorted = sortRules([general, longer, account]);
    expect(sorted.map((item) => item.id)).toEqual(["c", "b", "a"]);
    expect(decideCategory(tx(), sorted, KNOWN)).toMatchObject({ categoryId: "health" });
  });

  it("categoria do provedor quando não há regra", () => {
    expect(decideCategory(tx({ providerCategory: "Food and Drinks" }), [], KNOWN)).toEqual({
      categoryId: "food",
      source: "provider",
      ruleId: null,
    });
  });

  it("palavra-chave na descrição ou no estabelecimento", () => {
    expect(decideCategory(tx({ description: "IFOOD *LANCHE" }), [], KNOWN)).toMatchObject({
      categoryId: "restaurants",
      source: "keyword",
    });
    expect(decideCategory(tx({ merchantKey: "Netflix.com" }), [], KNOWN)).toMatchObject({
      categoryId: "subscriptions",
    });
  });

  it.each([
    ["MERCADO LIVRE", "shopping"],
    ["MERCADOLIVRE*LOJA", "shopping"],
    ["MERCADO DO BAIRRO", "groceries"],
    ["MERCADO PAGO*UBER", "transport"],
  ])("%s é %s", (description, categoryId) => {
    const known = new Set([...KNOWN, "shopping", "groceries", "transport"]);
    expect(decideCategory(tx({ description }), [], known)).toMatchObject({ categoryId });
  });

  it("meio de pagamento sozinho não diz a categoria", () => {
    expect(decideCategory(tx({ description: "MERCADO PAGO" }), [], KNOWN)).toBeNull();
  });

  it("receita só em entrada; gasto só em saída; transferência nos dois", () => {
    expect(decideCategory(tx({ description: "SALARIO EMPRESA X" }), [], KNOWN)).toBeNull();
    expect(
      decideCategory(tx({ description: "SALARIO EMPRESA X", direction: "credit" }), [], KNOWN),
    ).toMatchObject({ categoryId: "salary" });
    expect(decideCategory(tx({ description: "UBER", direction: "credit" }), [], KNOWN)).toBeNull();
    expect(
      decideCategory(tx({ providerCategory: "Transfers", direction: "credit" }), [], KNOWN),
    ).toMatchObject({ categoryId: "transfers" });
  });

  it("sem nada que case: null, nunca 'Outros'", () => {
    expect(decideCategory(tx({ description: "XPTO 123" }), [], KNOWN)).toBeNull();
  });

  it("ignora categoria do mapa ou da palavra-chave que não existe na lista", () => {
    expect(decideCategory(tx({ description: "UBER" }), [], new Set(["food"]))).toBeNull();
  });
});
