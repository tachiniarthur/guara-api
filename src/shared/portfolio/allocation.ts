/**
 * Alocação atual × alvo do perfil, por classe, com texto NEUTRO: descreve a diferença, nunca
 * recomenda comprar ou vender um ativo. Limites de tolerância PROVISÓRIOS.
 *
 * TS puro, sem Nest.
 */
import { dec } from "../finance/decimal";
import {
  ASSET_CLASSES,
  ASSET_CLASS_LABELS,
  type AllocationByClass,
  type AssetClass,
} from "./asset-classes";

/** Diferença até este valor (em pontos percentuais) conta como "dentro do alvo". */
export const ALIGNED_TOLERANCE_PP = "2.00";
/** A prévia avisa quando a posição nova afasta a classe do alvo além deste valor. */
export const PREVIEW_WARNING_PP = "5.00";

export const ALLOCATION_STATUSES = ["aligned", "above", "below"] as const;
export type AllocationStatus = (typeof ALLOCATION_STATUSES)[number];

export interface AllocationItem {
  assetClass: AssetClass;
  label: string;
  valueCents: number;
  currentPct: string;
  targetPct: string | null;
  /** atual − alvo, em pontos percentuais. */
  differencePp: string | null;
  status: AllocationStatus | null;
  message: string | null;
}

const ppText = (value: string) => dec(value).abs().toFixed(1).replace(".", ",");
const pctText = (value: string) => dec(value).toFixed(1).replace(".", ",");

function statusOf(differencePp: string): AllocationStatus {
  const diff = dec(differencePp);
  if (diff.abs().lte(ALIGNED_TOLERANCE_PP)) return "aligned";
  return diff.isPositive() ? "above" : "below";
}

function messageOf(label: string, status: AllocationStatus, differencePp: string): string {
  if (status === "aligned") return `${label} está dentro do alvo do seu perfil.`;
  const side = status === "above" ? "acima" : "abaixo";
  return `${label} está ${ppText(differencePp)} p.p. ${side} do alvo do seu perfil.`;
}

/**
 * `valueByClass` em centavos; `target` em porcentagem com 2 casas, ou `null` sem perfil.
 * Carteira vazia: todas as classes com 0%.
 */
export function compareAllocation(
  valueByClass: Record<AssetClass, number>,
  target: AllocationByClass | null,
): AllocationItem[] {
  const total = ASSET_CLASSES.reduce((sum, c) => sum + valueByClass[c], 0);
  return ASSET_CLASSES.map((assetClass) => {
    const label = ASSET_CLASS_LABELS[assetClass];
    const currentPct =
      total === 0 ? "0.00" : dec(valueByClass[assetClass]).dividedBy(total).times(100).toFixed(2);
    if (!target) {
      return {
        assetClass,
        label,
        valueCents: valueByClass[assetClass],
        currentPct,
        targetPct: null,
        differencePp: null,
        status: null,
        message: null,
      };
    }
    const differencePp = dec(currentPct).minus(target[assetClass]).toFixed(2);
    const status = total === 0 ? null : statusOf(differencePp);
    return {
      assetClass,
      label,
      valueCents: valueByClass[assetClass],
      currentPct,
      targetPct: target[assetClass],
      differencePp,
      status,
      message: status === null ? null : messageOf(label, status, differencePp),
    };
  });
}

export interface PreviewWarning {
  assetClass: AssetClass;
  message: string;
}

/**
 * Avisos da prévia: classes que a posição nova afasta do alvo (a diferença cresce em módulo)
 * e que terminam fora do alvo por mais de `PREVIEW_WARNING_PP`.
 */
export function previewWarnings(
  before: AllocationItem[],
  after: AllocationItem[],
): PreviewWarning[] {
  const warnings: PreviewWarning[] = [];
  for (const item of after) {
    const previous = before.find((b) => b.assetClass === item.assetClass);
    if (item.differencePp === null || item.targetPct === null) continue;
    const afterGap = dec(item.differencePp).abs();
    const beforeGap = previous?.differencePp ? dec(previous.differencePp).abs() : dec(0);
    if (afterGap.lte(PREVIEW_WARNING_PP) || afterGap.lte(beforeGap)) continue;
    const side = dec(item.differencePp).isPositive() ? "acima" : "abaixo";
    warnings.push({
      assetClass: item.assetClass,
      message:
        `Com esta posição, ${item.label} passa a ${pctText(item.currentPct)}% da carteira, ` +
        `${ppText(item.differencePp)} p.p. ${side} do alvo do seu perfil ` +
        `(${pctText(item.targetPct)}%).`,
    });
  }
  return warnings;
}
