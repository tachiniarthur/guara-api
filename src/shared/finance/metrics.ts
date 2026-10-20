/**
 * Métricas de desempenho de séries de preço, em decimal. Convenções:
 * - séries em ordem cronológica, um ponto por pregão;
 * - ano de 252 pregões (padrão do mercado brasileiro);
 * - volatilidade: desvio-padrão amostral dos retornos diários simples × √252;
 * - Sharpe: (retorno anualizado − CDI anualizado no mesmo período) ÷ volatilidade anualizada.
 *
 * Tudo devolve `null` quando a série não tem pontos suficientes: a API não inventa número.
 * TS puro, sem Nest.
 */
import { Decimal, type DecimalInput, dec } from "./decimal";

export const TRADING_DAYS_PER_YEAR = 252;

/** Retorno total do período: fim ÷ início − 1. */
export function periodReturn(start: DecimalInput, end: DecimalInput): Decimal | null {
  const base = dec(start);
  if (base.isZero() || base.isNegative()) return null;
  return dec(end).dividedBy(base).minus(1);
}

/** Retornos diários simples de uma série de preços. */
export function dailyReturns(prices: DecimalInput[]): Decimal[] {
  const values = prices.map(dec);
  const returns: Decimal[] = [];
  for (let i = 1; i < values.length; i += 1) {
    const previous = values[i - 1]!;
    if (previous.isZero()) continue;
    returns.push(values[i]!.dividedBy(previous).minus(1));
  }
  return returns;
}

/** Volatilidade anualizada. Precisa de ao menos 2 retornos (3 preços). */
export function annualizedVolatility(prices: DecimalInput[]): Decimal | null {
  const returns = dailyReturns(prices);
  if (returns.length < 2) return null;
  const mean = returns.reduce((sum, r) => sum.plus(r), new Decimal(0)).dividedBy(returns.length);
  const variance = returns
    .reduce((sum, r) => sum.plus(r.minus(mean).pow(2)), new Decimal(0))
    .dividedBy(returns.length - 1);
  return variance.sqrt().times(new Decimal(TRADING_DAYS_PER_YEAR).sqrt());
}

/** Anualiza um retorno total obtido em `tradingDays` pregões: (1 + R)^(252/n) − 1. */
export function annualizeReturn(totalReturn: DecimalInput, tradingDays: number): Decimal | null {
  if (tradingDays <= 0) return null;
  const growth = dec(totalReturn).plus(1);
  if (growth.isNegative() || growth.isZero()) return null;
  return growth.pow(new Decimal(TRADING_DAYS_PER_YEAR).dividedBy(tradingDays)).minus(1);
}

/**
 * Acumula taxas diárias em porcentagem (como a série 12 do SGS, "0.050788" = 0,050788% ao dia):
 * Π(1 + r/100) − 1.
 */
export function accumulateDailyRates(dailyRatesPercent: DecimalInput[]): Decimal {
  return dailyRatesPercent
    .reduce<Decimal>((acc, rate) => acc.times(dec(rate).dividedBy(100).plus(1)), new Decimal(1))
    .minus(1);
}

/** Sharpe com o CDI como taxa livre de risco, no mesmo período. `null` sem volatilidade. */
export function sharpeRatio(input: {
  assetReturn: DecimalInput;
  riskFreeReturn: DecimalInput;
  tradingDays: number;
  annualizedVolatility: DecimalInput | null;
}): Decimal | null {
  if (input.annualizedVolatility === null) return null;
  const volatility = dec(input.annualizedVolatility);
  if (volatility.isZero()) return null;
  const asset = annualizeReturn(input.assetReturn, input.tradingDays);
  const riskFree = annualizeReturn(input.riskFreeReturn, input.tradingDays);
  if (asset === null || riskFree === null) return null;
  return asset.minus(riskFree).dividedBy(volatility);
}
