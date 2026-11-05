/**
 * Desempenho de um ativo numa janela: retorno, CDI no mesmo período, volatilidade e Sharpe.
 * Junta as métricas de `metrics.ts` com a escolha da janela sobre séries diárias.
 *
 * TS puro, sem Nest.
 */
import { addDaysToDayKey } from "../dates/day-key";
import type { Decimal } from "./decimal";
import { accumulateDailyRates, annualizedVolatility, periodReturn, sharpeRatio } from "./metrics";

/** Preço de fechamento (ajustado, de preferência) em reais, string decimal. */
export interface PricePoint {
  date: string;
  price: string;
}

/** Taxa diária em % (CDI da Brapi, série `cdi`). */
export interface DailyRatePoint {
  date: string;
  value: string;
}

export interface PeriodPerformance {
  from: string;
  to: string;
  return: Decimal;
  cdi: Decimal | null;
  volatility: Decimal | null;
  sharpe: Decimal | null;
}

/**
 * Até quantos dias depois do início pedido o primeiro ponto ainda vale como base. Cobre fim de
 * semana e feriado, e o caso da série vir exatamente com o tamanho da janela (ex.: "3mo").
 */
const BASE_TOLERANCE_DAYS = 7;

/**
 * Desempenho de `start` até o último ponto. A base é o último pregão até `start`; sem ele, o
 * primeiro ponto se estiver a até 7 dias. Série curta demais devolve `null` (não inventa).
 *
 * `annualize: false` (ex.: cripto, que negocia todo dia) deixa volatilidade e Sharpe `null`,
 * porque a convenção de 252 pregões não se aplica.
 */
export function periodPerformance(
  points: PricePoint[],
  cdi: DailyRatePoint[] | null,
  start: string,
  options: { annualize: boolean } = { annualize: true },
): PeriodPerformance | null {
  if (points.length < 2) return null;
  let baseIndex = -1;
  for (let i = 0; i < points.length && points[i]!.date <= start; i += 1) baseIndex = i;
  if (baseIndex === -1) {
    if (points[0]!.date > addDaysToDayKey(start, BASE_TOLERANCE_DAYS)) return null;
    baseIndex = 0;
  }
  const window = points.slice(baseIndex);
  if (window.length < 2) return null;
  const base = window[0]!;
  const last = window[window.length - 1]!;

  const totalReturn = periodReturn(base.price, last.price);
  if (totalReturn === null) return null;

  const rates = cdi?.filter((point) => point.date > base.date && point.date <= last.date) ?? [];
  const cdiReturn =
    cdi && rates.length > 0 ? accumulateDailyRates(rates.map((p) => p.value)) : null;

  const prices = window.map((point) => point.price);
  const volatility = options.annualize ? annualizedVolatility(prices) : null;
  const sharpe =
    options.annualize && cdiReturn !== null
      ? sharpeRatio({
          assetReturn: totalReturn,
          riskFreeReturn: cdiReturn,
          tradingDays: window.length - 1,
          annualizedVolatility: volatility,
        })
      : null;

  return {
    from: base.date,
    to: last.date,
    return: totalReturn,
    cdi: cdiReturn,
    volatility,
    sharpe,
  };
}
