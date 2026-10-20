import {
  b3SessionWindow,
  isB3SessionOpen,
  isB3TradingDay,
  nextB3SessionOpen,
} from "@/shared/dates";

const MIN_TTL_SECONDS = 60;
const MAX_TTL_SECONDS = 24 * 60 * 60;
/** Folga depois do fechamento para pegar o preço final (a fonte atualiza com atraso). */
const AFTER_CLOSE_GRACE_SECONDS = 5 * 60;

/**
 * Por quanto tempo guardar cotação ou histórico diário da B3. Com o pregão aberto, o intervalo
 * de atualização do plano da Brapi (buscar antes disso devolve o mesmo dado). Logo depois do
 * fechamento, mais um ciclo, para pegar o fechamento. Fora disso, até a próxima abertura
 * (no máximo 24 h).
 */
export function marketDataTtlSeconds(now: Date, refreshSeconds: number): number {
  if (isQuoteWindow(now, refreshSeconds)) return refreshSeconds;
  const untilOpen = Math.ceil((nextB3SessionOpen(now).getTime() - now.getTime()) / 1000);
  return Math.max(MIN_TTL_SECONDS, Math.min(untilOpen, MAX_TTL_SECONDS));
}

/** Cotação ainda pode mudar agora? (pregão aberto ou no ciclo logo depois do fechamento) */
export function isQuoteWindow(now: Date, refreshSeconds: number): boolean {
  if (isB3SessionOpen(now)) return true;
  if (!isB3TradingDay(now)) return false;
  const sinceClose = (now.getTime() - b3SessionWindow(now).closesAt.getTime()) / 1000;
  return sinceClose >= 0 && sinceClose < refreshSeconds + AFTER_CLOSE_GRACE_SECONDS;
}
