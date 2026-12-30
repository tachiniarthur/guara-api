import { EMPTY_LABEL, dayLabel, moneyLabel, moneyValue, percentLabel } from "@/shared/format";
import type {
  Belonging,
  BelongingPreviewQuery,
  BelongingPreviewResponse,
  BelongingScreenResponse,
} from "@/shared/schemas";

const KIND_LABELS: Record<Belonging["kind"], string> = {
  real_estate: "Imóvel",
  vehicle: "Veículo",
};

export function belongingKindLabel(kind: Belonging["kind"]): string {
  return KIND_LABELS[kind];
}

/** Um imóvel ou veículo e quanto ele pesa no patrimônio. */
export function toBelongingScreen(
  belonging: Belonging,
  netWorthCents: number,
): BelongingScreenResponse {
  const { valueCents, netCents } = belonging;
  const debtCents = belonging.debtCents ?? 0;
  const isFinanced = debtCents > 0;
  return {
    id: belonging.id,
    kind: belonging.kind,
    name: belonging.name,
    caption: `${belongingKindLabel(belonging.kind)} · ${isFinanced ? "financiado" : "quitado"}`,
    value: moneyValue(valueCents),
    valuedLabel: `Valor informado por você em ${dayLabel(belonging.valueDate)}`,
    net: moneyValue(netCents),
    netWorthShareLabel: netWorthShareLabel(netCents, netWorthCents),
    financing: isFinanced
      ? { debt: moneyValue(debtCents), paidPct: paidPct(netCents, valueCents) }
      : null,
    form: {
      name: belonging.name,
      valueCents,
      valueDate: belonging.valueDate,
      debtCents: belonging.debtCents,
    },
  };
}

/** O patrimônio de hoje e como fica com o bem que está sendo cadastrado. */
export function toBelongingPreview(
  { valueCents, debtCents = 0 }: BelongingPreviewQuery,
  netWorthCents: number,
): BelongingPreviewResponse {
  const netCents = (valueCents ?? 0) - debtCents;
  return {
    netWorthToday: moneyValue(netWorthCents),
    netWorthAfter: moneyValue(netWorthCents + netCents),
    addedLabel: valueCents ? `+${moneyLabel(valueCents)}` : EMPTY_LABEL,
    net: moneyValue(valueCents ? netCents : null),
  };
}

function netWorthShareLabel(netCents: number, netWorthCents: number): string {
  if (netWorthCents <= 0) return EMPTY_LABEL;
  return `${percentLabel(Math.max(0, (netCents / netWorthCents) * 100))} do total`;
}

/** Quanto do bem já é da pessoa; dívida maior que o valor conta como nada. */
function paidPct(netCents: number, valueCents: number): number | null {
  if (valueCents === 0) return null;
  return Math.max(0, Math.round((netCents / valueCents) * 100));
}
