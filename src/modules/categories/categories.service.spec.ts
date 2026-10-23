import type { CategoryRow } from "./categories.repository";
import { toCategoryTree } from "./categories.service";
import { CategorizationService } from "./categorization.service";

const row = (id: string, parentId: string | null, kind = "expense"): CategoryRow => ({
  id,
  parentId,
  name: id.toUpperCase(),
  kind,
  sortOrder: 1,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

describe("toCategoryTree", () => {
  it("mantém a ordem e pendura as subcategorias na categoria", () => {
    const tree = toCategoryTree([
      row("housing", null),
      row("food", null),
      row("restaurants", "food"),
      row("groceries", "food"),
      row("salary", null, "income"),
    ]);
    expect(tree.map((category) => category.id)).toEqual(["housing", "food", "salary"]);
    expect(tree[1]).toEqual({
      id: "food",
      name: "FOOD",
      kind: "expense",
      subcategories: [
        { id: "restaurants", name: "RESTAURANTS" },
        { id: "groceries", name: "GROCERIES" },
      ],
    });
    expect(tree[0]!.subcategories).toEqual([]);
  });
});

describe("CategorizationService (stub do contrato C2)", () => {
  it("devolve null para cada item, na mesma ordem e com a mesma chave", async () => {
    const service = new CategorizationService();
    const item = {
      description: "UBER *TRIP",
      merchantKey: "uber",
      providerCategory: "Transporte",
      accountId: null,
      amountCents: 2_350,
      direction: "debit" as const,
    };
    await expect(
      service.categorize({} as never, "user", [
        { ...item, key: "a" },
        { ...item, key: "b" },
      ]),
    ).resolves.toEqual([
      { key: "a", categoryId: null, source: null },
      { key: "b", categoryId: null, source: null },
    ]);
  });
});
