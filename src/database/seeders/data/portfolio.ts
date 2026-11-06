import { addDaysToDayKey, addMonthsToDayKey } from "@/shared/dates";
import type { AssetClass, InstrumentType, RiskLevel } from "@/shared/portfolio";

/**
 * Dados de exemplo da carteira (ambiente de teste, enquanto o Open Finance e as cotações pagas não
 * estão ligados): posições com as movimentações, bens, metas, alertas, simulações, perfil de
 * investidor, taxas de referência e um ano de fotos do patrimônio. Função pura e determinística:
 * a mesma data dá sempre o mesmo conjunto. Os lançamentos vêm do `generateDevSeed`.
 *
 * Posições com ticker levam também um valor informado: com a cotação disponível, ela vence; sem
 * cotação (serviço fora, ativo fora do plano), a tela ainda mostra um valor.
 */

export interface DemoMovement {
  occurredOn: string;
  amountCents: number;
  /** Só ativos com ticker. */
  quantity: string | null;
}

export interface DemoPosition {
  key: string;
  instrumentType: InstrumentType;
  assetClass: AssetClass;
  risk: RiskLevel;
  name: string;
  symbol: string | null;
  quantity: string;
  averagePriceCents: number;
  costCents: number;
  manualValueCents: number;
  country: string | null;
  issuer: string | null;
  ratePct: string | null;
  rateIndex: "cdi" | "selic" | "ipca" | null;
  maturesOn: string | null;
  purchasedOn: string;
  movements: DemoMovement[];
}

export interface DemoCatalogEntry {
  symbol: string;
  name: string;
  assetType: "stock" | "etf" | "fii";
}

export interface DemoBelonging {
  kind: "real_estate" | "vehicle";
  name: string;
  valueCents: number;
  valueDate: string;
  debtCents: number | null;
}

export interface DemoGoal {
  key: string;
  name: string;
  targetCents: number;
  targetDate: string;
  /** Progresso pelo valor informado ou pelas posições vinculadas. */
  progress:
    { source: "manual"; currentCents: number } | { source: "positions"; positions: string[] };
  /** Simulação de exemplo que originou a meta (chave em `simulations`). */
  simulation: string | null;
}

export interface DemoPriceAlert {
  symbol: string;
  direction: "buy" | "sell";
  /** Alvo relativo ao preço atual (0.9 = 10% abaixo), para nunca nascer já atingido. */
  factor: number;
}

export type DemoSimulation =
  | {
      key: string;
      kind: "retirement";
      name: string;
      input: {
        currentAge: number;
        retirementAge: number;
        monthlyContributionCents: number;
        desiredMonthlyIncomeCents: number;
      };
    }
  | {
      key: string;
      kind: "goal";
      name: string;
      input: {
        targetCents: number;
        months: number;
        initialCents: number;
        monthlyContributionCents: number;
      };
    }
  | {
      key: string;
      kind: "spending_cut";
      name: string;
      input: { monthlyAmountCents: number; months: number; description: string };
    };

export interface DemoSnapshot {
  snapshotDate: string;
  investedValueCents: number;
  costCents: number;
  belongingsNetCents: number;
  totalCents: number;
}

export interface DemoReferenceRate {
  series: "cdi" | "selic_target" | "ipca_12m";
  valuePct: string;
  referenceDate: string;
}

/** Fatia de um gasto que vira teto (média dos 3 meses × fator). */
export interface DemoBudgetRule {
  categoryId: string | null;
  factor: number;
}

export interface DemoPortfolioData {
  catalog: DemoCatalogEntry[];
  positions: DemoPosition[];
  belongings: DemoBelonging[];
  goals: DemoGoal[];
  priceAlerts: DemoPriceAlert[];
  simulations: DemoSimulation[];
  budgets: DemoBudgetRule[];
  investorProfileAnswers: Record<string, string>;
  referenceRates: DemoReferenceRate[];
  snapshots: DemoSnapshot[];
  savings: { name: string; maskedNumber: string; balanceCents: number };
}

const SEED = 20_261_105;
const SNAPSHOT_DAYS = 365;

/** mulberry32, o mesmo PRNG do gerador de lançamentos. */
function prng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

interface QuotedSpec {
  key: string;
  instrumentType: "stock" | "etf" | "fii";
  symbol: string;
  name: string;
  /** Duas compras: [meses atrás, quantidade, preço em centavos]. */
  buys: [number, number, number][];
  /** Preço de reserva hoje (sem cotação). */
  fallbackPriceCents: number;
}

interface FixedSpec {
  key: string;
  instrumentType: "treasury" | "cdb" | "lci_lca" | "fund";
  assetClass: AssetClass;
  risk: RiskLevel;
  name: string;
  issuer: string;
  /** Aportes: [meses atrás, valor]. */
  buys: [number, number][];
  /** Valor de hoje sobre o custo (1.08 = 8% de ganho). */
  growth: number;
  ratePct: string | null;
  rateIndex: "cdi" | "selic" | "ipca" | null;
  /** Vencimento em meses a partir de hoje. */
  maturesInMonths: number | null;
}

const QUOTED: QuotedSpec[] = [
  {
    key: "petr4",
    instrumentType: "stock",
    symbol: "PETR4",
    name: "Petrobras PN",
    buys: [
      [11, 120, 3_520],
      [4, 80, 3_420],
    ],
    fallbackPriceCents: 3_812,
  },
  {
    key: "itub4",
    instrumentType: "stock",
    symbol: "ITUB4",
    name: "Itaú Unibanco PN",
    buys: [
      [10, 200, 3_120],
      [2, 100, 3_210],
    ],
    fallbackPriceCents: 3_420,
  },
  {
    key: "vale3",
    instrumentType: "stock",
    symbol: "VALE3",
    name: "Vale ON",
    buys: [[9, 100, 6_420]],
    fallbackPriceCents: 5_980,
  },
  {
    key: "bova11",
    instrumentType: "etf",
    symbol: "BOVA11",
    name: "iShares Ibovespa",
    buys: [
      [12, 30, 11_950],
      [6, 20, 12_330],
    ],
    fallbackPriceCents: 12_840,
  },
  {
    key: "hglg11",
    instrumentType: "fii",
    symbol: "HGLG11",
    name: "CSHG Logística",
    buys: [[8, 40, 16_050]],
    fallbackPriceCents: 16_310,
  },
  {
    key: "mxrf11",
    instrumentType: "fii",
    symbol: "MXRF11",
    name: "Maxi Renda",
    buys: [
      [7, 400, 1_020],
      [3, 200, 990],
    ],
    fallbackPriceCents: 985,
  },
];

const FIXED: FixedSpec[] = [
  {
    key: "selic",
    instrumentType: "treasury",
    assetClass: "fixed_income",
    risk: "low",
    name: "Tesouro Selic 2029",
    issuer: "Tesouro Nacional",
    buys: [
      [12, 1_000_000],
      [5, 500_000],
    ],
    growth: 1.0949,
    ratePct: "100",
    rateIndex: "selic",
    maturesInMonths: 40,
  },
  {
    key: "cdb",
    instrumentType: "cdb",
    assetClass: "fixed_income",
    risk: "low",
    name: "CDB 110% do CDI",
    issuer: "Banco Exemplo",
    buys: [[10, 1_000_000]],
    growth: 1.0841,
    ratePct: "110",
    rateIndex: "cdi",
    maturesInMonths: 26,
  },
  {
    key: "lci",
    instrumentType: "lci_lca",
    assetClass: "fixed_income",
    risk: "low",
    name: "LCI 95% do CDI",
    issuer: "Banco Exemplo",
    buys: [[8, 500_000]],
    growth: 1.0578,
    ratePct: "95",
    rateIndex: "cdi",
    maturesInMonths: 16,
  },
  {
    key: "fund",
    instrumentType: "fund",
    assetClass: "alternatives",
    risk: "medium",
    name: "Fundo Multimercado Exemplo",
    issuer: "Gestora Exemplo",
    buys: [[6, 300_000]],
    growth: 1.0615,
    ratePct: null,
    rateIndex: null,
    maturesInMonths: null,
  },
];

const BELONGINGS = (today: string): DemoBelonging[] => [
  {
    kind: "real_estate",
    name: "Apartamento",
    valueCents: 48_000_000,
    valueDate: addMonthsToDayKey(today, -2),
    debtCents: 21_500_000,
  },
  {
    kind: "vehicle",
    name: "Onix 2021",
    valueCents: 7_850_000,
    valueDate: addMonthsToDayKey(today, -1),
    debtCents: null,
  },
];

export function generateDemoPortfolio(today: string): DemoPortfolioData {
  const random = prng(SEED);

  const positions: DemoPosition[] = [];
  for (const spec of QUOTED) {
    const movements: DemoMovement[] = spec.buys.map(([monthsAgo, quantity, price]) => ({
      occurredOn: addMonthsToDayKey(today, -monthsAgo),
      amountCents: quantity * price,
      quantity: String(quantity),
    }));
    const quantity = spec.buys.reduce((sum, [, qty]) => sum + qty, 0);
    const costCents = movements.reduce((sum, item) => sum + item.amountCents, 0);
    positions.push({
      key: spec.key,
      instrumentType: spec.instrumentType,
      assetClass: spec.instrumentType === "fii" ? "real_estate" : "equities",
      risk: spec.instrumentType === "fii" ? "medium" : "high",
      name: spec.name,
      symbol: spec.symbol,
      quantity: String(quantity),
      averagePriceCents: Math.round(costCents / quantity),
      costCents,
      manualValueCents: quantity * spec.fallbackPriceCents,
      country: "BR",
      issuer: null,
      ratePct: null,
      rateIndex: null,
      maturesOn: null,
      purchasedOn: movements[0]!.occurredOn,
      movements,
    });
  }
  for (const spec of FIXED) {
    const movements: DemoMovement[] = spec.buys.map(([monthsAgo, amount]) => ({
      occurredOn: addMonthsToDayKey(today, -monthsAgo),
      amountCents: amount,
      quantity: null,
    }));
    const costCents = movements.reduce((sum, item) => sum + item.amountCents, 0);
    positions.push({
      key: spec.key,
      instrumentType: spec.instrumentType,
      assetClass: spec.assetClass,
      risk: spec.risk,
      name: spec.name,
      symbol: null,
      quantity: "1",
      averagePriceCents: costCents,
      costCents,
      manualValueCents: Math.round(costCents * spec.growth),
      country: "BR",
      issuer: spec.issuer,
      ratePct: spec.ratePct,
      rateIndex: spec.rateIndex,
      maturesOn:
        spec.maturesInMonths === null ? null : addMonthsToDayKey(today, spec.maturesInMonths),
      purchasedOn: movements[0]!.occurredOn,
      movements,
    });
  }

  const belongings = BELONGINGS(today);
  const belongingsNetCents = belongings.reduce(
    (sum, item) => sum + item.valueCents - (item.debtCents ?? 0),
    0,
  );

  // Fotos diárias até ontem (a de hoje é do job `snapshot-portfolio`). Cada aporte cresce em
  // linha reta do custo até o valor de hoje, com uma oscilação pequena na renda variável.
  const snapshots: DemoSnapshot[] = [];
  for (let back = SNAPSHOT_DAYS; back >= 1; back -= 1) {
    const day = addDaysToDayKey(today, -back);
    let invested = 0;
    let cost = 0;
    for (const position of positions) {
      const ratio = position.manualValueCents / position.costCents;
      const volatile = position.symbol !== null;
      for (const movement of position.movements) {
        if (movement.occurredOn > day) continue;
        const held = daysBetween(movement.occurredOn, day);
        const span = Math.max(daysBetween(movement.occurredOn, today), 1);
        const drift = 1 + (ratio - 1) * (held / span);
        const noise = volatile ? 1 + (random() - 0.5) * 0.03 : 1;
        invested += Math.round(movement.amountCents * drift * noise);
        cost += movement.amountCents;
      }
    }
    // Financiamento: a dívida cai um pouco a cada mês até o valor de hoje.
    const debtExtra = Math.round((back / 30) * 120_000);
    const belongingsNet = belongingsNetCents - debtExtra;
    snapshots.push({
      snapshotDate: day,
      investedValueCents: invested,
      costCents: cost,
      belongingsNetCents: belongingsNet,
      totalCents: invested + belongingsNet,
    });
  }

  const reserveKeys = ["selic", "lci"];

  return {
    catalog: QUOTED.map((spec) => ({
      symbol: spec.symbol,
      name: spec.name,
      assetType: spec.instrumentType,
    })),
    positions,
    belongings,
    goals: [
      {
        key: "reserve",
        name: "Reserva de emergência",
        targetCents: 3_000_000,
        targetDate: addMonthsToDayKey(today, 12),
        progress: { source: "positions", positions: reserveKeys },
        simulation: null,
      },
      {
        key: "trip",
        name: "Viagem para o Japão",
        targetCents: 2_800_000,
        targetDate: addMonthsToDayKey(today, 24),
        progress: { source: "manual", currentCents: 620_000 },
        simulation: "trip",
      },
      {
        key: "home",
        name: "Entrada do apartamento novo",
        targetCents: 12_000_000,
        targetDate: addMonthsToDayKey(today, 60),
        progress: { source: "manual", currentCents: 1_850_000 },
        simulation: null,
      },
    ],
    priceAlerts: [
      { symbol: "PETR4", direction: "buy", factor: 0.9 },
      { symbol: "ITUB4", direction: "sell", factor: 1.12 },
      { symbol: "VALE3", direction: "buy", factor: 0.92 },
    ],
    simulations: [
      {
        key: "retirement",
        kind: "retirement",
        name: "Aposentadoria aos 60",
        input: {
          currentAge: 32,
          retirementAge: 60,
          monthlyContributionCents: 150_000,
          desiredMonthlyIncomeCents: 1_000_000,
        },
      },
      {
        key: "trip",
        kind: "goal",
        name: "Viagem para o Japão",
        input: {
          targetCents: 2_500_000,
          months: 24,
          initialCents: 620_000,
          monthlyContributionCents: 80_000,
        },
      },
      {
        key: "delivery",
        kind: "spending_cut",
        name: "Menos delivery",
        input: { monthlyAmountCents: 30_000, months: 12, description: "delivery" },
      },
    ],
    budgets: [
      { categoryId: null, factor: 1.05 },
      { categoryId: "food", factor: 0.95 },
      { categoryId: "transport", factor: 1.15 },
      { categoryId: "health", factor: 1.3 },
      { categoryId: "subscriptions", factor: 1.1 },
    ],
    investorProfileAnswers: {
      horizon: "3_5y",
      goal: "balanced",
      drawdown: "hold",
      experience: "funds",
      emergency_reserve: "3_6m",
      savings_rate: "10_20",
    },
    referenceRates: [
      { series: "cdi", valuePct: "13.65", referenceDate: addDaysToDayKey(today, -1) },
      { series: "selic_target", valuePct: "13.75", referenceDate: addDaysToDayKey(today, -1) },
      {
        series: "ipca_12m",
        valuePct: "4.58",
        referenceDate: `${addMonthsToDayKey(today, -2).slice(0, 7)}-01`,
      },
    ],
    snapshots,
    savings: { name: "Poupança", maskedNumber: "•••• 5678", balanceCents: 1_284_550 },
  };
}
