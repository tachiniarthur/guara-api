import { joinWithAnd, moneyValue, wholeMoneyValue } from "@/shared/format";
import { INSTRUMENT_SHORT_LABELS } from "@/shared/portfolio";
import type { InvestmentsScreenResponse, Position } from "@/shared/schemas";
import { positionCountLabel, positionShortName, sumValues } from "./position-item";

type Exposure = InvestmentsScreenResponse["exposure"];

const HOME_COUNTRY = "BR";
const TOP_ASSETS = 5;
const COUNTRY_NAMES: Record<string, string> = { BR: "Brasil", US: "Estados Unidos" };

/** Onde a carteira está no mundo, do país com mais dinheiro ao com menos. */
export function toExposure(positions: readonly Position[]): Exposure {
  const investedCents = sumValues(positions);
  const shareOf = (cents: number) =>
    investedCents === 0 ? 0 : Math.round((cents / investedCents) * 100);

  const countries = [...new Set(positions.map(countryOf))]
    .map((code) => {
      const held = positions.filter((position) => countryOf(position) === code);
      const cents = sumValues(held);
      return {
        code,
        name: code === null ? "Sem país definido" : (COUNTRY_NAMES[code] ?? code),
        detail: describeHoldings(held),
        sharePct: shareOf(cents),
        value: wholeMoneyValue(cents),
        assets: held
          .toSorted((a, b) => (b.valueCents ?? 0) - (a.valueCents ?? 0))
          .slice(0, TOP_ASSETS)
          .map((position) => ({
            id: position.id,
            name: positionShortName(position),
            value: moneyValue(position.valueCents),
          })),
      };
    })
    .toSorted((a, b) => b.sharePct - a.sharePct);
  const abroad = positions.filter((position) => {
    const country = countryOf(position);
    return country !== null && country !== HOME_COUNTRY;
  });
  return { countries, abroadPct: investedCents === 0 ? null : shareOf(sumValues(abroad)) };
}

/** Cripto não é de país nenhum; o que veio sem país é tratado como do Brasil. */
function countryOf({ instrumentType, country }: Position): string | null {
  return instrumentType === "crypto" ? null : (country ?? HOME_COUNTRY);
}

/** "3 posições: ação, fii e etf". */
function describeHoldings(positions: readonly Position[]): string {
  const kinds = positions.map(({ instrumentType }) =>
    INSTRUMENT_SHORT_LABELS[instrumentType].toLowerCase(),
  );
  return `${positionCountLabel(positions.length)}: ${joinWithAnd([...new Set(kinds)])}`;
}
