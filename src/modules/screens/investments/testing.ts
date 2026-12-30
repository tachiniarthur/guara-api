import type { Position } from "@/shared/schemas";

const LISTED: Position = {
  id: "6e0f3a52-3f4e-4d1b-9a57-0b6a2f6c1a01",
  assetClass: "equities",
  instrumentType: "stock",
  name: "PETROBRAS PN",
  symbol: "PETR4",
  risk: "high",
  quantity: "100.50000000",
  averagePriceCents: 3_000,
  costCents: 301_500,
  priceCents: 3_800,
  valueCents: 381_900,
  valuationSource: "quote",
  valuedOn: "2026-11-16",
  manualValueCents: null,
  manualValueDate: null,
  manualValueStale: false,
  gainCents: 80_400,
  returnPct: "26.67",
  portfolioPct: "38.19",
  country: "BR",
  micCode: null,
  currency: "BRL",
  originalAveragePrice: null,
  originalPrice: null,
  originalValue: null,
  fx: null,
  source: "malvo",
  externalId: null,
  issuer: null,
  issuedOn: null,
  purchasedOn: null,
  maturesOn: null,
  ratePct: null,
  rateIndex: null,
  fixedAnnualRatePct: null,
  createdAt: "2026-08-01T12:00:00.000Z",
  updatedAt: "2026-11-16T12:00:00.000Z",
};

/** Uma ação da B3 vinda do Open Finance, com o que o teste precisar mudar. */
export function positionOf(changes: Partial<Position> = {}): Position {
  return { ...LISTED, ...changes };
}

/** Um CDB cadastrado à mão, sem ticker. */
export function manualDepositOf(changes: Partial<Position> = {}): Position {
  return positionOf({
    id: "6e0f3a52-3f4e-4d1b-9a57-0b6a2f6c1a02",
    assetClass: "fixed_income",
    instrumentType: "cdb",
    name: "CDB Banco X",
    symbol: null,
    risk: "low",
    quantity: "1",
    priceCents: null,
    valueCents: 100_000,
    valuationSource: "manual",
    valuedOn: "2026-10-01",
    portfolioPct: "10",
    source: "manual",
    ...changes,
  });
}

/** Uma ação listada nos Estados Unidos, com os valores originais em dólar. */
export function usStockOf(changes: Partial<Position> = {}): Position {
  return positionOf({
    id: "6e0f3a52-3f4e-4d1b-9a57-0b6a2f6c1a03",
    instrumentType: "stock",
    name: "Apple Inc",
    symbol: "AAPL",
    country: "US",
    micCode: "XNAS",
    currency: "USD",
    averagePriceCents: 100_000,
    originalAveragePrice: "180.5",
    originalPrice: "230.10",
    originalValue: "2301",
    ...changes,
  });
}
