import type { Category } from "../schemas/categories.schema";

/** Nome de quem não tem categoria, igual em todas as telas. */
export const UNCATEGORIZED_NAME = "Sem categoria";

/** Como as rotas e o assistente chamam o grupo dos lançamentos sem categoria. */
export const UNCATEGORIZED_ID = "uncategorized";

export interface CategoryNames {
  nameOf: Map<string, string>;
  /** Categoria de cima de cada uma; `null` nas de primeiro nível. */
  parentOf: Map<string, string | null>;
  childrenOf: Map<string, string[]>;
}

/** Índices por id da árvore de categorias e subcategorias. */
export function categoryNames(tree: readonly Category[]): CategoryNames {
  const nameOf = new Map<string, string>();
  const parentOf = new Map<string, string | null>();
  const childrenOf = new Map<string, string[]>();
  for (const category of tree) {
    nameOf.set(category.id, category.name);
    parentOf.set(category.id, null);
    childrenOf.set(
      category.id,
      category.subcategories.map((sub) => sub.id),
    );
    for (const sub of category.subcategories) {
      nameOf.set(sub.id, sub.name);
      parentOf.set(sub.id, category.id);
    }
  }
  return { nameOf, parentOf, childrenOf };
}

/**
 * As categorias que um filtro alcança: a de cima com as subcategorias, a subcategoria sozinha ou
 * `null` (sem categoria) em `uncategorized`. `undefined` quando a categoria não existe.
 */
export function categoryScope(
  { nameOf, childrenOf }: CategoryNames,
  id: string,
): Array<string | null> | undefined {
  if (id === UNCATEGORIZED_ID) return [null];
  return nameOf.has(id) ? [id, ...(childrenOf.get(id) ?? [])] : undefined;
}
