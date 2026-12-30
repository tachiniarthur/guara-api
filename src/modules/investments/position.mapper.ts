import { dec } from "@/shared/finance";
import {
  type AssetClass,
  type InstrumentType,
  type PortfolioValuation,
  isManualValueStale,
  quoteKey,
} from "@/shared/portfolio";
import type { MovementResponse, Position, PositionListQuery } from "@/shared/schemas";
import type { MovementRow, PositionRow } from "./investments.repository";
import type { PortfolioQuotes } from "./portfolio-valuation";

/** A posição como a API devolve: cadastro, cotação e avaliação juntos. */
export function toPosition(
  row: PositionRow,
  valued: PortfolioValuation["positions"][number],
  quotes: PortfolioQuotes,
  today: string,
): Position {
  const priceCents = quotes.priceOf(row);
  const foreign =
    row.symbol && row.micCode ? quotes.foreign.get(quoteKey(row.symbol, row.micCode)) : null;
  const originalPrice = foreign?.quote.price ?? null;
  return {
    id: row.id,
    assetClass: row.assetClass as AssetClass,
    instrumentType: row.instrumentType as InstrumentType,
    name: row.name,
    symbol: row.symbol,
    risk: row.risk as Position["risk"],
    quantity: dec(row.quantity).toFixed(),
    averagePriceCents: row.averagePriceCents,
    costCents: valued.costCents,
    priceCents,
    valueCents: valued.valueCents,
    valuationSource: valued.valuationSource,
    valuedOn: valued.valuedOn,
    manualValueCents: row.manualValueCents,
    manualValueDate: row.manualValueDate,
    manualValueStale: isManualValueStale(row.manualValueDate, today),
    gainCents: valued.gainCents,
    returnPct: valued.returnPct,
    portfolioPct: valued.portfolioPct,
    country: row.country,
    micCode: row.micCode,
    currency: row.currency,
    originalAveragePrice:
      row.originalAveragePrice === null ? null : dec(row.originalAveragePrice).toFixed(),
    originalPrice,
    originalValue:
      originalPrice === null ? null : dec(row.quantity).times(originalPrice).toFixed(2),
    fx: foreign?.fx
      ? {
          pair: foreign.fx.pair,
          rate: foreign.fx.rate,
          date: foreign.fx.date,
          kind: foreign.fx.kind,
        }
      : null,
    source: row.source as Position["source"],
    externalId: row.externalId,
    issuer: row.issuer,
    issuedOn: row.issuedOn,
    purchasedOn: row.purchasedOn,
    maturesOn: row.maturesOn,
    ratePct: row.ratePct === null ? null : dec(row.ratePct).toFixed(),
    rateIndex: row.rateIndex as Position["rateIndex"],
    fixedAnnualRatePct:
      row.fixedAnnualRatePct === null ? null : dec(row.fixedAnnualRatePct).toFixed(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toMovement(row: MovementRow): MovementResponse["movement"] {
  return {
    id: row.id,
    positionId: row.positionId,
    kind: row.kind as MovementResponse["movement"]["kind"],
    amountCents: row.amountCents,
    quantity: row.quantity === null ? null : dec(row.quantity).toFixed(),
    occurredOn: row.occurredOn,
    createdAt: row.createdAt.toISOString(),
  };
}

const toNumber = (decimal: string | null) => (decimal === null ? null : Number(decimal));

const SORT_KEYS: Record<PositionListQuery["sortBy"], (position: Position) => number | null> = {
  value: ({ valueCents }) => valueCents,
  portfolio_pct: ({ portfolioPct }) => toNumber(portfolioPct),
  return_pct: ({ returnPct }) => toNumber(returnPct),
};

/** Ordena; sem valor (ou sem retorno) fica sempre no fim. Empate: nome. */
export function sortPositions(positions: Position[], query: PositionListQuery): Position[] {
  const key = SORT_KEYS[query.sortBy];
  const direction = query.order === "asc" ? 1 : -1;
  return [...positions].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka === null && kb === null) return a.name.localeCompare(b.name, "pt-BR");
    if (ka === null) return 1;
    if (kb === null) return -1;
    return ka === kb ? a.name.localeCompare(b.name, "pt-BR") : direction * (ka - kb);
  });
}
