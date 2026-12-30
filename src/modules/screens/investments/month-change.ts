import { EMPTY_LABEL, moneyLabel, signedPercentLabel, withSign } from "@/shared/format";

/** "+R$ 120,00 em novembro (+1,2%)"; sem a foto do mês anterior, "—". */
export function monthChangeLabel(
  investedCents: number,
  changeCents: number | null,
  monthName: string,
): string {
  if (changeCents === null) return EMPTY_LABEL;
  const change = withSign(changeCents, moneyLabel(Math.abs(changeCents)));
  const initialCents = investedCents - changeCents;
  const percent =
    initialCents === 0 ? "" : ` (${signedPercentLabel((changeCents / initialCents) * 100)})`;
  return `${change} em ${monthName}${percent}`;
}
