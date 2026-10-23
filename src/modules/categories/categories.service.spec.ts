import type { CategoriesRepository, CategoryRow } from "./categories.repository";
import type { CategoryRuleRow, CategoryRulesRepository } from "./category-rules.repository";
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

describe("CategorizationService.categorize", () => {
  const rules = (rows: Array<Partial<CategoryRuleRow>>) =>
    ({
      list: () =>
        Promise.resolve(
          rows.map((row, index) => ({
            id: `r${index}`,
            userId: "user",
            categoryId: "food",
            matchType: "description",
            pattern: "x",
            accountId: null,
            minAmountCents: null,
            maxAmountCents: null,
            createdAt: new Date(0),
            updatedAt: new Date(0),
            ...row,
          })),
        ),
    }) as unknown as CategoryRulesRepository;
  const categories = {
    ids: () => Promise.resolve(new Set(["food", "transport", "restaurants", "salary"])),
  } as unknown as CategoriesRepository;
  const item = {
    description: "UBER *TRIP",
    merchantKey: null,
    providerCategory: null,
    accountId: null,
    amountCents: 2_350,
    direction: "debit" as const,
  };

  it("devolve a categoria e a origem de cada item, na mesma ordem e com a mesma chave", async () => {
    const service = new CategorizationService(
      rules([{ categoryId: "food", pattern: "padaria do ze", matchType: "merchant" }]),
      categories,
    );
    await expect(
      service.categorize({} as never, "user", [
        { ...item, key: "a" },
        { ...item, key: "b", merchantKey: "Padaria do Zé", description: "PAG*PADARIA" },
        { ...item, key: "c", description: "XPTO" },
      ]),
    ).resolves.toEqual([
      { key: "a", categoryId: "transport", source: "keyword" },
      { key: "b", categoryId: "food", source: "rule" },
      { key: "c", categoryId: null, source: null },
    ]);
  });

  it("lista vazia não consulta o banco", async () => {
    const service = new CategorizationService(
      {
        list: () => Promise.reject(new Error("não devia ler")),
      } as unknown as CategoryRulesRepository,
      categories,
    );
    await expect(service.categorize({} as never, "user", [])).resolves.toEqual([]);
  });
});
