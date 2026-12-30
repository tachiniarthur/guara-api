/** Bolsas dos EUA que cotamos (ISO 10383), com o nome que a pessoa conhece. */
const US_EXCHANGE_LABELS: Record<string, string> = {
  XNAS: "Nasdaq",
  XNYS: "NYSE",
  ARCX: "NYSE Arca",
  BATS: "Cboe",
  XASE: "NYSE American",
};

/** Nome da bolsa do ativo; sem código, a B3. */
export function exchangeLabel(micCode: string | null): string {
  return micCode === null ? "B3" : (US_EXCHANGE_LABELS[micCode] ?? micCode);
}
