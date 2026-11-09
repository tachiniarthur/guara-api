import { isUsSessionOpen, lastUsSessionClose } from "@/shared/dates";

/** Com o pregão dos EUA aberto, o preço em cache vale 15 minutos. */
export const US_OPEN_TTL_MS = 15 * 60 * 1000;
/** Folga depois do fechamento para a fonte publicar o preço final. */
export const US_AFTER_CLOSE_GRACE_MS = 5 * 60 * 1000;

/**
 * O preço buscado em `fetchedAt` ainda serve agora? Pregão aberto: validade curta. Fechado (noite,
 * fim de semana, feriado): vale até a próxima abertura, desde que tenha sido buscado depois do
 * último fechamento (mais a folga), então cada fechamento custa uma busca só. O fechamento basta
 * para o patrimônio.
 */
export function isUsQuoteFresh(fetchedAt: Date, now: Date): boolean {
  const age = now.getTime() - fetchedAt.getTime();
  if (isUsSessionOpen(now)) return age < US_OPEN_TTL_MS;
  const settled = lastUsSessionClose(now).getTime() + US_AFTER_CLOSE_GRACE_MS;
  // Logo depois do fechamento, ainda dentro da folga: segue a regra do pregão aberto.
  if (now.getTime() < settled) return age < US_OPEN_TTL_MS;
  return fetchedAt.getTime() >= settled;
}
