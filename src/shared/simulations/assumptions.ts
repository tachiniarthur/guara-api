/**
 * Premissas do simulador: o que o usuário informou ou o padrão das taxas atuais do Banco
 * Central (CDI anualizado para a rentabilidade, IPCA de 12 meses para a inflação). Sem a taxa
 * padrão e sem valor do usuário, a premissa fica faltando: a API pede o valor, não inventa.
 * TS puro, sem Nest.
 */
import { dec } from "../finance";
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
export type ReturnSource = "user" | "cdi";
export type InflationSource = "user" | "ipca_12m";

export interface ResolvedAssumptions {
  /** `null` se falta alguma premissa (veja `missing`). */
  assumptions: Assumptions | null;
  missing: AssumptionField[];
  sources: { annualReturn: ReturnSource; annualInflation: InflationSource };
}

/** Escolhe entre o valor do usuário e o padrão do Banco Central, campo a campo. */
export function resolveAssumptions(
  input: Partial<Assumptions> | undefined,
  rates: Partial<Record<ReferenceRateSeries, ReferenceRate>>,
): ResolvedAssumptions {
  const defaultReturn = rates.cdi && dec(rates.cdi.valuePct).toString();
  const defaultInflation = rates.ipca_12m && dec(rates.ipca_12m.valuePct).toString();
  const annualReturnPct = input?.annualReturnPct ?? defaultReturn;
  const annualInflationPct = input?.annualInflationPct ?? defaultInflation;
  const missing: AssumptionField[] = [];
  if (annualReturnPct === undefined) missing.push("annualReturnPct");
  if (annualInflationPct === undefined) missing.push("annualInflationPct");
  return {
    assumptions:
      annualReturnPct !== undefined && annualInflationPct !== undefined
        ? { annualReturnPct, annualInflationPct }
        : null,
    missing,
    sources: {
      annualReturn: input?.annualReturnPct !== undefined ? "user" : "cdi",
      annualInflation: input?.annualInflationPct !== undefined ? "user" : "ipca_12m",
    },
  };
}
