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

interface TextPart {
  text: string;
  isEmphasized: boolean;
}

/** Trecho comum de uma frase com destaques. */
export function plainText(text: string): TextPart {
  return { text, isEmphasized: false };
}

/** Trecho em destaque de uma frase. */
export function emphasizedText(text: string): TextPart {
  return { text, isEmphasized: true };
}

/** Primeira e última iniciais ("Marina Duarte" vira "MD"); um nome só, as duas primeiras letras. */
export function initialsLabel(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0] ?? "";
  const last = words.at(-1) ?? "";
  const initials = words.length > 1 ? `${first.charAt(0)}${last.charAt(0)}` : first.slice(0, 2);
  return initials.toUpperCase();
}
