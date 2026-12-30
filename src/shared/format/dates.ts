import { tz } from "@date-fns/tz";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { APP_TIME_ZONE, addDaysToDayKey, dayKeyInSaoPaulo } from "../dates";
import { capitalize } from "./text";

const inSaoPaulo = tz(APP_TIME_ZONE);

/** Instante no fuso de São Paulo e em pt-BR, no padrão do date-fns ("dd/MM/yyyy"). */
export function dateLabel(instant: Date | string, pattern = "dd/MM/yyyy"): string {
  return format(new Date(instant), pattern, { in: inSaoPaulo, locale: ptBR });
}

/** Dia civil ("2026-11-17") no padrão do date-fns, sem mudar de dia por causa do fuso. */
export function dayLabel(dayKey: string, pattern = "dd/MM/yyyy"): string {
  return dateLabel(`${dayKey}T12:00:00-03:00`, pattern);
}

/** "Hoje", "Ontem" ou "5 nov". */
export function relativeDayLabel(dayKey: string, now: Date): string {
  const today = dayKeyInSaoPaulo(now);
  if (dayKey === today) return "Hoje";
  if (dayKey === addDaysToDayKey(today, -1)) return "Ontem";
  return compactDayLabel(dayKey);
}

/** "5 nov". */
export function compactDayLabel(dayKey: string): string {
  return dayLabel(dayKey, "d MMM").replace(".", "");
}

/** "5 de nov". */
export function shortDayLabel(dayKey: string): string {
  return dayLabel(dayKey, "d 'de' MMM").replace(".", "");
}

/** "Quarta, 30 de dezembro". */
export function weekdayDateLabel(now: Date): string {
  return capitalize(dateLabel(now, "EEEE, d 'de' MMMM").replace("-feira", ""));
}

/** "Bom dia", "Boa tarde" ou "Boa noite", pela hora de São Paulo. */
export function greetingLabel(now: Date): string {
  const hour = Number(dateLabel(now, "H"));
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

/** "Atualizado há 5 min", "Atualizado há 3 h" ou "Atualizado em 5/11"; nunca atualizado: `null`. */
export function updatedAgoLabel(instant: string | null, now: Date): string | null {
  if (instant === null) return null;
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(instant).getTime()) / 60_000));
  if (minutes < 60) return `Atualizado há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Atualizado há ${hours} h`;
  return `Atualizado em ${dateLabel(instant, "d/MM")}`;
}

/** "Hoje, 14:30" ou "5 nov, 14:30". */
export function relativeInstantLabel(instant: string, now: Date): string {
  const day = relativeDayLabel(dayKeyInSaoPaulo(new Date(instant)), now);
  return `${day}, ${dateLabel(instant, "HH:mm")}`;
}
