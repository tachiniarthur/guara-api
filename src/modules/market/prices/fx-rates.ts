import { addDaysToDayKey, b3Holidays, dayKeyInSaoPaulo } from "@/shared/dates";
import { dec } from "@/shared/finance";
import type { FxKind, FxRateRow } from "./prices.repository";

/** Pares usados hoje: o dólar em reais. */
export type FxPair = "USD-BRL";

/** Câmbio usado numa conversão: o valor e o dia dele (o que o app mostra ao lado do valor). */
export interface FxRate {
  pair: FxPair;
  /** Reais por 1 unidade da moeda de origem, texto decimal. */
  rate: string;
  /** Dia do câmbio, "YYYY-MM-DD" em São Paulo. */
  date: string;
  /** `close`: fechamento PTAX do dia; `spot`: cotação do momento. */
  kind: FxKind;
  quotedAt: Date | null;
}

/** A cotação do momento vale por meia hora; depois, busca de novo. */
export const SPOT_TTL_MS = 30 * 60 * 1000;
/** Janela para achar o último fechamento antes de um dia sem PTAX (fim de semana, feriado). */
export const CLOSE_LOOKBACK_DAYS = 10;

/**
 * Dia com PTAX: dia útil bancário (segunda a sexta, fora dos feriados nacionais). Usa o
 * calendário da B3, menos 24 e 31 de dezembro, que não têm pregão mas têm PTAX.
 */
export function hasPtax(day: string): boolean {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  if (day.endsWith("-12-24") || day.endsWith("-12-31")) return true;
  return !b3Holidays(year).has(day);
}

/** Entre o fechamento salvo e o dia pedido não há nenhum dia com PTAX? */
function noPtaxBetween(saved: string, day: string): boolean {
  for (
    let current = addDaysToDayKey(saved, 1);
    current <= day;
    current = addDaysToDayKey(current, 1)
  ) {
    if (hasPtax(current)) return false;
  }
  return true;
}

export const toFxRate = (row: FxRateRow): FxRate => ({
  pair: row.pair as FxPair,
  // `numeric(18, 8)` volta com 8 casas ("5.38700000"): devolve o decimal enxuto.
  rate: dec(row.rate).toString(),
  date: row.rateDate,
  kind: row.kind as FxKind,
  quotedAt: row.quotedAt,
});

/** A cotação do momento salva ainda vale? */
export const isSpotFresh = (row: FxRateRow, now: Date): boolean =>
  now.getTime() - row.fetchedAt.getTime() < SPOT_TTL_MS;

/** Primeiro dia da janela de busca do fechamento de `day`. */
export const closeWindowStart = (day: string): string => addDaysToDayKey(day, -CLOSE_LOOKBACK_DAYS);

/**
 * O fechamento salvo responde pelo dia? O do próprio dia, ou o último antes dele quando os dias
 * do meio não têm PTAX (fim de semana, feriado) e a série já foi buscada depois do dia.
 */
export const closeAnswers = (row: FxRateRow, day: string): boolean =>
  row.rateDate === day ||
  (noPtaxBetween(row.rateDate, day) && dayKeyInSaoPaulo(row.fetchedAt) > day);
