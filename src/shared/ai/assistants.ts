/**
 * Os assistentes do chat e quem atende uma mensagem. TS puro, sem Nest. Os textos de sistema e
 * as personalidades ficam em `modules/ai/prompts`.
 */

export const ASSISTANT_IDS = [
  "capivara",
  "pacu",
  "caramelo",
  "onca",
  "tamandua",
  "quero-quero",
] as const;
export type AssistantId = (typeof ASSISTANT_IDS)[number];

/** Os que a Capivara pode chamar (ela mesma não). */
export const SPECIALIST_IDS = ASSISTANT_IDS.filter(
  (id): id is Exclude<AssistantId, "capivara"> => id !== "capivara",
);

const MENTION = /@([\p{L}-]+)/gu;

/** "@Onça" → "onca"; "@quero-quero" e "@queroquero" → "queroquero". */
function mentionKey(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/-/g, "");
}

const BY_MENTION = new Map<string, AssistantId>(ASSISTANT_IDS.map((id) => [mentionKey(id), id]));

/** O primeiro assistente mencionado com `@` no texto; `null` se nenhum. */
export function mentionedAssistant(text: string): AssistantId | null {
  for (const match of text.matchAll(MENTION)) {
    const id = BY_MENTION.get(mentionKey(match[1]!));
    if (id) return id;
  }
  return null;
}
