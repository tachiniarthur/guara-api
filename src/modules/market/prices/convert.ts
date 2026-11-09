import { dec, reaisToCents } from "@/shared/finance";
import type { FxRate } from "./fx-rates.service";

/**
 * Valor em centavos de real de um valor na moeda do ativo (texto decimal), arredondando só no
 * fim (meio para o par). Real: direto. Dólar: × câmbio. Sem câmbio ou outra moeda: `null`.
 */
export function toBrlCents(
  amount: string | null,
  currency: string,
  fx: Pick<FxRate, "pair" | "rate"> | null,
): number | null {
  if (amount === null) return null;
  if (currency === "BRL") return reaisToCents(amount);
  if (fx === null || fx.pair !== `${currency}-BRL`) return null;
  return reaisToCents(dec(amount).times(fx.rate));
}

/** Preço em texto decimal ("350.79") para centavos da própria moeda (35079), meio para o par. */
export function toMinorUnits(amount: string | null): number | null {
  return amount === null ? null : reaisToCents(amount);
}
