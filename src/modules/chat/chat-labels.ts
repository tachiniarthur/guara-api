import { dayKeyInSaoPaulo } from "@/shared/dates";
import { capitalize, dateLabel } from "@/shared/format";
import type { Conversation } from "@/shared/schemas";

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;

/** Dias inteiros entre a data e hoje, no calendário de São Paulo. */
function daysAgo(instant: Date, now: Date): number {
  const [day, today] = [instant, now].map((date) => Date.parse(dayKeyInSaoPaulo(date)));
  return Math.round((today! - day!) / DAY_MS);
}

const isSameYear = (a: Date, b: Date): boolean => dateLabel(a, "yyyy") === dateLabel(b, "yyyy");

/** Período da conversa no histórico: hoje, ontem, os últimos 6 dias e, antes disso, o mês. */
export function conversationGroup(lastMessageAt: Date, now: Date): Conversation["group"] {
  const days = daysAgo(lastMessageAt, now);
  if (days <= 0) return { key: "today", label: "Hoje" };
  if (days === 1) return { key: "yesterday", label: "Ontem" };
  if (days < WEEK_DAYS) return { key: "week", label: "Esta semana" };
  const pattern = isSameYear(lastMessageAt, now) ? "MMMM" : "MMMM 'de' yyyy";
  return {
    key: dateLabel(lastMessageAt, "yyyy-MM"),
    label: capitalize(dateLabel(lastMessageAt, pattern)),
  };
}

/** Ao lado do título: a hora (hoje), "ontem", o dia da semana ou a data ("3 out", "3 out 2025"). */
export function messageTimeLabel(instant: Date, now: Date): string {
  const days = daysAgo(instant, now);
  if (days <= 0) return dateLabel(instant, "HH:mm");
  if (days === 1) return "ontem";
  if (days < WEEK_DAYS) return dateLabel(instant, "EEE").replace(".", "");
  return dateLabel(instant, isSameYear(instant, now) ? "d MMM" : "d MMM yyyy").replace(".", "");
}

/** "Hoje, 14:32", "Ontem, 09:10" ou "3 de out, 18:05" (marcador no começo da conversa). */
export function startedLabel(createdAt: Date, now: Date): string {
  const days = daysAgo(createdAt, now);
  const time = dateLabel(createdAt, "HH:mm");
  if (days <= 0) return `Hoje, ${time}`;
  if (days === 1) return `Ontem, ${time}`;
  const pattern = isSameYear(createdAt, now) ? "d 'de' MMM" : "d 'de' MMM 'de' yyyy";
  return `${dateLabel(createdAt, pattern).replace(".", "")}, ${time}`;
}
