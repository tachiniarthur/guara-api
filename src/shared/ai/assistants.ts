/**
 * Os assistentes do chat e quem atende uma mensagem. TS puro, sem Nest. Os textos de sistema e
 * as personalidades ficam em `modules/ai/prompts`.
 */

export const ASSISTANT_IDS = [
  "guara",
  "capivara",
  "pacu",
  "caramelo",
  "onca",
  "tamandua",
  "quero_quero",
] as const;
export type AssistantId = (typeof ASSISTANT_IDS)[number];

/**
 * Quem recebe a pergunta quando ninguém foi chamado e passa para o assistente certo: o próprio
 * chat do Guará, sem bicho (decisão de 27/10/2026; antes era a Capivara).
 */
export const ROUTER_ID = "guara" as const;

/** Os assistentes de verdade, escolhidos no plano (a Capivara cuida das dúvidas gerais). */
export const SPECIALIST_IDS = ASSISTANT_IDS.filter(
  (id): id is Exclude<AssistantId, typeof ROUTER_ID> => id !== ROUTER_ID,
);
export type SpecialistId = (typeof SPECIALIST_IDS)[number];

const MENTION = /@([\p{L}_-]+)/gu;

/** "@Onça" → "onca"; "@quero-quero", "@quero_quero" e "@queroquero" → "queroquero". */
function mentionKey(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[-_]/g, "");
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
