import { type CategorySpending, changeVsAverage, shareOf, totalsByCategory } from "./insights";

const sum = (categoryId: string | null, spentCents: number, count = 1): CategorySpending => ({
  categoryId,
  spentCents,
  count,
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
      [
        sum("restaurants", 3_000),
        sum("groceries", 5_000),
        sum("food", 1_000),
        sum("transport", 2_000),
      ],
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

  it("sem categoria é grupo próprio; o que foi todo estornado fica fora", () => {
    const totals = totalsByCategory(
      [sum("restaurants", 5_000, 2), sum("groceries", -1_500), sum(null, 700), sum("transport", 0)],
      PARENTS,
    );
    expect(totals).toEqual([
      {
        categoryId: "food",
        spentCents: 3_500,
        count: 3,
        subcategories: [{ categoryId: "restaurants", spentCents: 5_000 }],
      },
      { categoryId: null, spentCents: 700, count: 1, subcategories: [] },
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
