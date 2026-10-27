/**
 * Texto de comparação: sem acento, minúsculo, só letras e números separados por um espaço
 * ("LOJA  Açaí*SP" → "loja acai sp"). Usado nas regras, nas palavras-chave e no mapa do provedor.
 */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** `true` se `phrase` aparece em `text` como palavra(s) inteira(s); os dois já normalizados. */
export function containsWords(text: string, phrase: string): boolean {
  if (phrase === "") return false;
  return ` ${text} `.includes(` ${phrase} `);
}
