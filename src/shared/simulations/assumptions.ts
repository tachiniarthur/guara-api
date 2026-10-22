/**
 * Premissas do simulador: o que o usuário informou ou o padrão. Inflação padrão: IPCA de 12
 * meses. Rentabilidade padrão pelo prazo: até `shortHorizonMaxMonths`, o CDI anualizado atual;
 * acima disso, uma taxa real de longo prazo composta com a inflação em uso, porque o CDI de
 * hoje não dura 30 anos. Sem a taxa padrão e sem valor do usuário, a premissa fica faltando: a
 * API pede o valor, não inventa. TS puro, sem Nest.
 */
import { Decimal, dec, percentToFraction } from "../finance";
import type { Assumptions } from "./projection";

export const REFERENCE_RATE_SERIES = ["cdi", "selic_target", "ipca_12m"] as const;
export type ReferenceRateSeries = (typeof REFERENCE_RATE_SERIES)[number];

/** Sincronização mais velha que isso: a taxa vem com `stale: true` (o job roda todo dia). */
export const REFERENCE_RATE_STALE_HOURS = 48;

export interface ReferenceRate {
  series: ReferenceRateSeries;
  /** % ao ano, como o banco guarda ("13.650000"). */
  valuePct: string;
  referenceDate: string;
  syncedAt: Date;
}

export interface ReferenceRateView {
  /** % ao ano sem zeros à direita ("13.65"); `null` se nunca houve valor. */
  pct: string | null;
  referenceDate: string | null;
  syncedAt: string | null;
  /** O último valor salvo é antigo (a fonte falhou nas últimas sincronizações). */
  stale: boolean | null;
}

export function referenceRateView(rate: ReferenceRate | undefined, now: Date): ReferenceRateView {
  if (!rate) return { pct: null, referenceDate: null, syncedAt: null, stale: null };
  const ageHours = (now.getTime() - rate.syncedAt.getTime()) / 3_600_000;
  return {
    pct: dec(rate.valuePct).toString(),
    referenceDate: rate.referenceDate,
    syncedAt: rate.syncedAt.toISOString(),
    stale: ageHours > REFERENCE_RATE_STALE_HOURS,
  };
}

export type AssumptionField = keyof Assumptions;
export type ReturnSource = "user" | "cdi" | "long_term_real";
export type InflationSource = "user" | "ipca_12m";

/** Regra da rentabilidade padrão por prazo (valores em `config/simulations.config.ts`). */
export interface ReturnByHorizonConfig {
  /** Até este prazo (inclusive), o padrão é o CDI atual. */
  shortHorizonMaxMonths: number;
  /** Acima dele, esta taxa real (% ao ano) composta com a inflação. */
  longTermRealReturnPct: string;
}

export interface ResolvedAssumptions {
  /** `null` se falta alguma premissa (veja `missing`). */
  assumptions: Assumptions | null;
  missing: AssumptionField[];
  sources: { annualReturn: ReturnSource; annualInflation: InflationSource };
  /** Prazo usado para escolher a rentabilidade padrão. */
  horizonMonths: number;
}

/** Rentabilidade nominal de uma taxa real composta com a inflação: (1+r)(1+i) − 1, 4 casas. */
export function nominalFromRealPct(realPct: string, inflationPct: string): string {
  return percentToFraction(realPct)
    .plus(1)
    .times(percentToFraction(inflationPct).plus(1))
    .minus(1)
    .times(100)
    .toDecimalPlaces(4, Decimal.ROUND_HALF_EVEN)
    .toString();
}

/**
 * Escolhe, campo a campo, entre o valor do usuário e o padrão. A inflação vem primeiro: no prazo
 * longo, a rentabilidade padrão depende dela (a do usuário, se ele informou).
 */
export function resolveAssumptions(
  input: Partial<Assumptions> | undefined,
  rates: Partial<Record<ReferenceRateSeries, ReferenceRate>>,
  horizonMonths: number,
  config: ReturnByHorizonConfig,
): ResolvedAssumptions {
  const annualInflationPct =
    input?.annualInflationPct ?? (rates.ipca_12m && dec(rates.ipca_12m.valuePct).toString());
  const longTerm = horizonMonths > config.shortHorizonMaxMonths;
  const defaultReturnSource: ReturnSource = longTerm ? "long_term_real" : "cdi";
  const defaultReturn = longTerm
    ? annualInflationPct !== undefined
      ? nominalFromRealPct(config.longTermRealReturnPct, annualInflationPct)
      : undefined
    : rates.cdi && dec(rates.cdi.valuePct).toString();
  const annualReturnPct = input?.annualReturnPct ?? defaultReturn;
  const missing: AssumptionField[] = [];
  // No prazo longo sem inflação, o que falta é só a inflação (a rentabilidade sai dela).
  if (annualReturnPct === undefined && !longTerm) missing.push("annualReturnPct");
  if (annualInflationPct === undefined) missing.push("annualInflationPct");
  return {
    assumptions:
      annualReturnPct !== undefined && annualInflationPct !== undefined
        ? { annualReturnPct, annualInflationPct }
        : null,
    missing,
    sources: {
      annualReturn: input?.annualReturnPct !== undefined ? "user" : defaultReturnSource,
      annualInflation: input?.annualInflationPct !== undefined ? "user" : "ipca_12m",
    },
    horizonMonths,
  };
}
