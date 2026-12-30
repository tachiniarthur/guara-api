/**
 * Avaliação da carteira: custo, valor atual, ganho e participação de cada posição, e os totais
 * por classe e por país. Dinheiro em centavos inteiros; quantidade e porcentagem em decimal,
 * arredondando para centavos só no fim.
 *
 * Regra do valor atual: ativo com ticker usa a cotação; sem cotação, o valor de mercado que a
 * instituição informou; depois, o informado pelo usuário; sem nenhum deles, `null` (fica fora dos totais e é contado em
 * `unvaluedPositions`). Nunca usa o custo como se fosse valor.
 *
 * TS puro, sem Nest.
 */
import { addDaysToDayKey } from "../dates/day-key";
import { type Decimal, dec, roundToCents, toPercentString } from "../finance/decimal";
import { ASSET_CLASSES, type AssetClass } from "./asset-classes";

export interface PositionForValuation {
  id: string;
  assetClass: AssetClass;
  /** Quantidade em decimal ("10", "0.5"). */
  quantity: string;
  averagePriceCents: number;
  /** Custo exato informado pela instituição; sem ele, quantidade × preço médio. */
  costCents?: number | null;
  symbol: string | null;
  /** Bolsa de fora do Brasil (ISO 10383); ausente ou `null` = B3. */
  micCode?: string | null;
  manualValueCents: number | null;
  /** "YYYY-MM-DD". */
  manualValueDate: string | null;
  /** Valor de mercado informado pela instituição (Open Finance) e o dia dele. */
  marketValueCents?: number | null;
  marketValueOn?: string | null;
  country: string | null;
}

/**
 * Chave da cotação de um ativo: o ticker sozinho na B3, `TICKER@MIC` fora (o ticker sozinho
 * colide entre mercados, ex.: `BTC` cripto × NYSE Arca).
 */
export const quoteKey = (symbol: string, micCode?: string | null): string =>
  micCode ? `${symbol}@${micCode}` : symbol;

export interface QuoteForValuation {
  priceCents: number | null;
  /** "YYYY-MM-DD" (dia da cotação em SP). */
  quotedOn: string | null;
}

/** Cotação do catálogo, valor informado pela instituição (Open Finance) ou valor manual. */
export type ValuationSource = "quote" | "institution" | "manual";

export interface ValuedPosition {
  id: string;
  assetClass: AssetClass;
  country: string | null;
  costCents: number;
  valueCents: number | null;
  valuationSource: ValuationSource | null;
  valuedOn: string | null;
  gainCents: number | null;
  /** Retorno sobre o custo, porcentagem com 2 casas. */
  returnPct: string | null;
  /** Participação no valor total avaliado, porcentagem com 2 casas. */
  portfolioPct: string | null;
}

/**
 * Teto por posição (R$ 100 bilhões) para custo, preço médio e valor informado. Bem acima de
 * qualquer carteira de pessoa física, e deixa as somas longe do limite do `bigint` e do
 * `Number.MAX_SAFE_INTEGER`.
 */
export const MAX_AMOUNT_CENTS = 10_000_000_000_000;

/** A posição passa do teto (custo, preço médio ou valor informado)? */
export function exceedsAmountLimit(
  position: Pick<PositionForValuation, "quantity" | "averagePriceCents" | "manualValueCents">,
): boolean {
  return (
    position.averagePriceCents > MAX_AMOUNT_CENTS ||
    (position.manualValueCents ?? 0) > MAX_AMOUNT_CENTS ||
    dec(position.quantity)
      .times(position.averagePriceCents)
      .dividedBy(100)
      .gt(MAX_AMOUNT_CENTS / 100)
  );
}

export function costOf(
  position: Pick<PositionForValuation, "quantity" | "averagePriceCents" | "costCents">,
): number {
  if (position.costCents != null) return position.costCents;
  return roundToCents(dec(position.quantity).times(position.averagePriceCents).dividedBy(100));
}

function percentOf(part: Decimal | number, whole: Decimal | number): string | null {
  const total = dec(whole);
  return total.isZero() ? null : toPercentString(dec(part).dividedBy(total));
}

export function valuePosition(
  position: PositionForValuation,
  quote: QuoteForValuation | null,
): Omit<ValuedPosition, "portfolioPct"> {
  const costCents = costOf(position);
  let valueCents: number | null = null;
  let valuationSource: ValuationSource | null = null;
  let valuedOn: string | null = null;
  if (position.symbol && quote?.priceCents != null) {
    valueCents = roundToCents(dec(position.quantity).times(quote.priceCents).dividedBy(100));
    valuationSource = "quote";
    valuedOn = quote.quotedOn;
  } else if (position.marketValueCents != null && position.marketValueOn != null) {
    valueCents = position.marketValueCents;
    valuationSource = "institution";
    valuedOn = position.marketValueOn;
  } else if (position.manualValueCents !== null) {
    valueCents = position.manualValueCents;
    valuationSource = "manual";
    valuedOn = position.manualValueDate;
  }
  const gainCents = valueCents === null ? null : valueCents - costCents;
  return {
    id: position.id,
    assetClass: position.assetClass,
    country: position.country,
    costCents,
    valueCents,
    valuationSource,
    valuedOn,
    gainCents,
    returnPct: gainCents === null ? null : percentOf(gainCents, costCents),
  };
}

export interface ClassTotal {
  assetClass: AssetClass;
  valueCents: number;
  pct: string | null;
}

export type CountryGroup = "brazil" | "abroad" | "unknown";

export interface PortfolioValuation {
  positions: ValuedPosition[];
  /** Soma dos valores conhecidos. */
  valueCents: number;
  /** Custo de todas as posições (com ou sem valor conhecido). */
  costCents: number;
  /** Custo só das posições com valor conhecido (base da rentabilidade). */
  valuedCostCents: number;
  gainCents: number;
  returnPct: string | null;
  unvaluedPositions: number;
  byClass: ClassTotal[];
  byCountry: Array<{ group: CountryGroup; valueCents: number; pct: string | null }>;
}

const countryGroup = (country: string | null): CountryGroup =>
  country === null ? "unknown" : country === "BR" ? "brazil" : "abroad";

export function valuePortfolio(
  positions: PositionForValuation[],
  quotes: Map<string, QuoteForValuation | null>,
): PortfolioValuation {
  const partial = positions.map((position) =>
    valuePosition(
      position,
      position.symbol ? (quotes.get(quoteKey(position.symbol, position.micCode)) ?? null) : null,
    ),
  );
  let valueCents = 0;
  let costCents = 0;
  let valuedCostCents = 0;
  let unvaluedPositions = 0;
  const byClass = new Map<AssetClass, number>(ASSET_CLASSES.map((c) => [c, 0]));
  const byCountry = new Map<CountryGroup, number>([
    ["brazil", 0],
    ["abroad", 0],
    ["unknown", 0],
  ]);
  for (const item of partial) {
    costCents += item.costCents;
    if (item.valueCents === null) {
      unvaluedPositions += 1;
      continue;
    }
    valueCents += item.valueCents;
    valuedCostCents += item.costCents;
    byClass.set(item.assetClass, byClass.get(item.assetClass)! + item.valueCents);
    const group = countryGroup(item.country);
    byCountry.set(group, byCountry.get(group)! + item.valueCents);
  }
  const gainCents = valueCents - valuedCostCents;
  return {
    positions: partial.map((item) => ({
      ...item,
      portfolioPct: item.valueCents === null ? null : percentOf(item.valueCents, valueCents),
    })),
    valueCents,
    costCents,
    valuedCostCents,
    gainCents,
    returnPct: percentOf(gainCents, valuedCostCents),
    unvaluedPositions,
    byClass: ASSET_CLASSES.map((assetClass) => ({
      assetClass,
      valueCents: byClass.get(assetClass)!,
      pct: percentOf(byClass.get(assetClass)!, valueCents),
    })),
    byCountry: [...byCountry].map(([group, value]) => ({
      group,
      valueCents: value,
      pct: percentOf(value, valueCents),
    })),
  };
}

/** Valor informado há mais de `days` dias (o front pode sugerir atualizar). */
export function isManualValueStale(valueDate: string | null, today: string, days = 30): boolean {
  return valueDate !== null && valueDate < addDaysToDayKey(today, -days);
}
