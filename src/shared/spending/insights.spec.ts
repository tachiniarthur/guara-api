import {
  type TransactionForInsights,
  changeVsAverage,
  shareOf,
  topMerchants,
  totalsByCategory,
} from "./insights";

const tx = (
  categoryId: string | null,
  amountCents: number,
  overrides: Partial<TransactionForInsights> = {},
): TransactionForInsights => ({
  occurredOn: "2026-10-10",
  amountCents,
  direction: "debit",
  kind: "purchase",
  categoryId,
  merchantKey: null,
  merchantName: null,
  ...overrides,
});

const PARENTS = new Map<string, string | null>([
  ["food", null],
  ["restaurants", "food"],
  ["groceries", "food"],
  ["transport", null],
]);

describe("totalsByCategory", () => {
  it("soma a subcategoria na mãe e guarda o detalhe", () => {
    const totals = totalsByCategory(
      [tx("restaurants", 3_000), tx("groceries", 5_000), tx("food", 1_000), tx("transport", 2_000)],
      PARENTS,
    );
    expect(totals).toEqual([
      {
        categoryId: "food",
        spentCents: 9_000,
        count: 3,
        subcategories: [
          { categoryId: "groceries", spentCents: 5_000 },
          { categoryId: "restaurants", spentCents: 3_000 },
        ],
      },
      { categoryId: "transport", spentCents: 2_000, count: 1, subcategories: [] },
    ]);
  });

  it("estorno desconta; sem categoria é grupo próprio; fatura e transferência ficam fora", () => {
    const totals = totalsByCategory(
      [
        tx("restaurants", 5_000),
        tx("restaurants", 1_500, { direction: "credit", kind: "refund" }),
        tx(null, 700),
        tx(null, 99_000, { kind: "card_bill_payment" }),
        tx("transport", 50_000, { kind: "transfer_own" }),
      ],
      PARENTS,
    );
    expect(totals.map((total) => [total.categoryId, total.spentCents])).toEqual([
      ["food", 3_500],
      [null, 700],
    ]);
  });
});

describe("shareOf e changeVsAverage", () => {
  it("parte do total e variação em porcentagem com 2 casas", () => {
    expect(shareOf(2_500, 10_000)).toBe("25.00");
    expect(shareOf(1, 3)).toBe("33.33");
    expect(shareOf(1, 0)).toBeNull();
    expect(changeVsAverage(11_000, 10_000)).toBe("10.00");
    expect(changeVsAverage(9_150, 10_000)).toBe("-8.50");
    expect(changeVsAverage(1, null)).toBeNull();
    expect(changeVsAverage(1, 0)).toBeNull();
  });
});

describe("topMerchants", () => {
  it("maiores por gasto, só com estabelecimento, até o limite", () => {
    const merchants = topMerchants(
      [
        tx("food", 1_000, { merchantKey: "ifood", merchantName: "iFood" }),
        tx("food", 2_000, { merchantKey: "ifood", merchantName: "iFood" }),
        tx("transport", 2_500, { merchantKey: "uber", merchantName: "Uber" }),
        tx("food", 9_999),
        tx("food", 100, { merchantKey: "padaria", merchantName: "Padaria" }),
      ],
      2,
    );
    expect(merchants).toEqual([
      { merchantKey: "ifood", merchantName: "iFood", spentCents: 3_000, count: 2 },
      { merchantKey: "uber", merchantName: "Uber", spentCents: 2_500, count: 1 },
    ]);
  });
});
