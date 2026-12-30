import {
  countLabel,
  dateLabel,
  moneyLabel,
  moneyValue,
  numberLabel,
  percentValue,
  withSign,
} from "@/shared/format";
import {
  ALIGNED_TOLERANCE_PP,
  type AllocationItem,
  type AssetClass,
  compareAllocation,
} from "@/shared/portfolio";
import type {
  AllocationProfilesScreenResponse,
  AllocationResponse,
  AllocationView,
  ClassComparison,
  InvestorProfile,
  QuestionnaireResponse,
} from "@/shared/schemas";

/** Diferença menor que isto some no arredondamento para uma casa. */
const VISIBLE_DIFFERENCE_PP = 0.05;

/** A carteira nas classes, contra o alvo do perfil respondido. */
export function toAllocationView(
  allocation: AllocationResponse,
  profile: InvestorProfile | null,
  positionCount: number,
): AllocationView {
  const { items, investedCents, unvaluedPositions } = allocation;
  const offTarget = items
    .filter(({ status }) => status === "above" || status === "below")
    .toSorted((a, b) => differenceSize(b) - differenceSize(a));
  const [biggest] = offTarget;
  return {
    profile: toProfile(profile),
    total: moneyValue(investedCents),
    assetCountLabel: countLabel(positionCount, "ativo", "ativos"),
    unvaluedNote: unvaluedNote(unvaluedPositions),
    classes: items.map((item) => ({
      ...toClassComparison(item),
      value: moneyValue(item.valueCents),
      ...toGap(item, investedCents),
      message: item.message,
    })),
    offTarget: {
      count: offTarget.length,
      countLabel: `${offTarget.length} de ${items.length}`,
      hint: `classes a mais de ${numberLabel(Number(ALIGNED_TOLERANCE_PP))} p.p. do alvo`,
      biggest: biggest ? toBiggestDifference(biggest) : null,
    },
  };
}

/** A carteira de hoje contra o alvo de cada perfil do questionário. */
export function toAllocationProfiles(
  allocation: AllocationResponse,
  questionnaire: QuestionnaireResponse,
  profile: InvestorProfile | null,
): AllocationProfilesScreenResponse {
  const { profiles } = questionnaire;
  const valueByClass = Object.fromEntries(
    allocation.items.map((item) => [item.assetClass, item.valueCents]),
  ) as Record<AssetClass, number>;
  return {
    countLabel: countLabel(profiles.length, "perfil", "perfis"),
    current: toProfile(profile),
    profiles: profiles.map(({ profile: kind, label, description, targetAllocation }) => {
      const target = Object.fromEntries(
        targetAllocation.map((item) => [item.assetClass, item.targetPct]),
      ) as Record<AssetClass, string>;
      return {
        kind,
        label,
        description,
        isCurrent: profile?.profile === kind,
        classes: compareAllocation(valueByClass, target).map(toClassComparison),
      };
    }),
  };
}

function toProfile(profile: InvestorProfile | null): AllocationView["profile"] {
  if (!profile) return null;
  return {
    kind: profile.profile,
    label: profile.label,
    answeredLabel: dateLabel(profile.createdAt),
  };
}

function toClassComparison(item: AllocationItem): ClassComparison {
  return {
    assetClass: item.assetClass,
    label: item.label,
    current: percentValue(Number(item.currentPct)),
    target: item.targetPct === null ? null : percentValue(Number(item.targetPct)),
    status: item.status,
    differenceLabel: item.differencePp === null ? null : differenceLabel(item.differencePp),
  };
}

/** Quanto falta ou sobra, em reais, para a classe chegar ao alvo. */
function toGap({ valueCents, targetPct }: AllocationItem, investedCents: number) {
  if (targetPct === null) return { targetValue: null, gapLabel: null };
  const targetCents = Math.round((investedCents * Number(targetPct)) / 100);
  return {
    targetValue: moneyValue(targetCents),
    gapLabel: gapLabel(valueCents - targetCents),
  };
}

function gapLabel(gapCents: number): string {
  if (gapCents === 0) return "no alvo";
  return gapCents > 0 ? `${moneyLabel(gapCents)} acima` : `faltam ${moneyLabel(-gapCents)}`;
}

function toBiggestDifference(
  item: AllocationItem,
): NonNullable<AllocationView["offTarget"]["biggest"]> {
  const side = item.status === "above" ? "acima" : "abaixo";
  return {
    label: item.label,
    differenceLabel: differenceLabel(item.differencePp ?? "0"),
    distanceLabel: `${numberLabel(differenceSize(item))} p.p. ${side}`,
  };
}

function differenceLabel(differencePp: string): string {
  const difference = Number(differencePp);
  const size = Math.abs(difference);
  if (size < VISIBLE_DIFFERENCE_PP) return "no alvo";
  return `${withSign(difference, numberLabel(size))} p.p.`;
}

function differenceSize({ differencePp }: AllocationItem): number {
  return Math.abs(Number(differencePp ?? 0));
}

function unvaluedNote(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? "1 posição sem valor ficou de fora da conta."
    : `${count} posições sem valor ficaram de fora da conta.`;
}
