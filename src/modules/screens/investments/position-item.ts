import {
  EMPTY_LABEL,
  countLabel,
  dayLabel,
  decimalMoneyLabel,
  moneyLabel,
  moneyValue,
  percentChange,
  percentValue,
  quantityLabel,
} from "@/shared/format";
import {
  ASSET_CLASS_LABELS,
  INSTRUMENT_SHORT_LABELS,
  RISK_LABELS,
  exchangeLabel,
} from "@/shared/portfolio";
import type { Position, PositionItem } from "@/shared/schemas";

/** Uma posição como as listas mostram. */
export function toPositionItem(position: Position): PositionItem {
  const isManual = position.source === "manual";
  const instrumentLabel = INSTRUMENT_SHORT_LABELS[position.instrumentType];
  return {
    id: position.id,
    name: positionShortName(position),
    description: position.symbol ? listedDescription(position) : instrumentLabel,
    assetClassLabel: ASSET_CLASS_LABELS[position.assetClass],
    instrumentType: position.instrumentType,
    instrumentLabel,
    risk: position.risk,
    riskLabel: RISK_LABELS[position.risk],
    origin: isManual ? "manual" : "open_finance",
    originLabel: isManual ? "Cadastro manual" : "Open Finance",
    originDetail: isManual ? manualDetail(position.valuedOn) : null,
    quantity: position.symbol ? quantityLabel(position.quantity) : null,
    averagePrice: position.symbol ? averagePriceLabel(position) : null,
    value: moneyValue(position.valueCents),
    originalValue: position.micCode ? decimalMoneyLabel(position.originalValue, "USD") : null,
    share: percentValue(toNumber(position.portfolioPct)),
    returnRate: percentChange(toNumber(position.returnPct)),
    hasMarketPage: listedSymbol(position) !== null,
  };
}

/** O ticker com cotação e histórico na fonte de mercado (B3 ou cripto); senão, `null`. */
export function listedSymbol({
  symbol,
  micCode,
}: Pick<Position, "symbol" | "micCode">): string | null {
  return micCode === null ? symbol : null;
}

/** O ticker, que é como a pessoa conhece o ativo; sem ele, o nome. */
export function positionShortName({ symbol, name }: Pick<Position, "symbol" | "name">): string {
  return symbol ?? name;
}

export function positionCountLabel(count: number): string {
  return countLabel(count, "posição", "posições");
}

/** O dia da cotação ou do valor mais recente da carteira. */
export function latestValuationDay(positions: readonly Position[]): string | null {
  const days = positions.flatMap(({ valuedOn }) => (valuedOn ? [valuedOn] : []));
  return days.sort().at(-1) ?? null;
}

export function sumValues(positions: readonly Position[]): number {
  return positions.reduce((sum, { valueCents }) => sum + (valueCents ?? 0), 0);
}

export function toNumber(decimal: string | null): number | null {
  return decimal === null ? null : Number(decimal);
}

function listedDescription({ name, micCode }: Position): string {
  return micCode ? `${name} · ${exchangeLabel(micCode)}` : name;
}

function manualDetail(valuedOn: string | null): string {
  return valuedOn ? `valor de ${dayLabel(valuedOn, "dd/MM")}` : EMPTY_LABEL;
}

function averagePriceLabel(position: Position): string {
  return position.micCode
    ? decimalMoneyLabel(position.originalAveragePrice, "USD")
    : moneyLabel(position.averagePriceCents);
}
