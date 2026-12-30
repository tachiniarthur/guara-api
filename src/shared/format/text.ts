export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Contagem com a palavra no número certo ("1 meta", "3 metas"). */
export function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

const listFormat = new Intl.ListFormat("pt-BR", { type: "conjunction" });

/** Itens numa frase ("ação, FII e ETF"). */
export function joinWithAnd(items: string[]): string {
  return listFormat.format(items);
}
