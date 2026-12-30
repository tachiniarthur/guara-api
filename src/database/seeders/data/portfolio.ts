import { addDaysToDayKey, addMonthsToDayKey } from "@/shared/dates";
import type { AssetClass, InstrumentType, RiskLevel } from "@/shared/portfolio";
import { DEFAULT_PORTFOLIO_PROFILE, type PortfolioProfile } from "./profiles";
import type { Random } from "./random";

/*
 * Carteira, bens, metas, alertas, simulações, perfil de investidor e taxas de referência
 * sorteados. Posições com ticker levam um valor informado de reserva: com cotação disponível,
 * vale a cotação; sem ela (serviço fora, ativo fora do plano), a tela ainda mostra um valor.
 */

export interface DemoMovement {
  kind: "contribution" | "redemption";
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
  rateIndex: "cdi" | "selic" | "ipca" | "prefixed" | null;
  maturesOn: string | null;
  purchasedOn: string;
  movements: DemoMovement[];
}

export interface DemoCatalogEntry {
  symbol: string;
  name: string;
  assetType: "stock" | "unit" | "etf" | "fii" | "bdr";
}

export interface DemoBelonging {
  kind: "real_estate" | "vehicle";
  name: string;
  valueCents: number;
  valueDate: string;
  debtCents: number | null;
}

export interface DemoGoal {
  name: string;
  targetCents: number;
  targetDate: string;
  progress:
    { source: "manual"; currentCents: number } | { source: "positions"; positions: string[] };
  /** Nome da simulação de exemplo ligada à meta. */
  simulation: string | null;
}

export interface DemoPriceAlert {
  symbol: string;
  direction: "buy" | "sell";
  /** Alvo relativo ao preço de agora (0.9 = 10% abaixo). */
  factor: number;
  /** Já disparou: o alvo foi atingido há alguns dias. */
  triggered: boolean;
  /** Preço de reserva (sem cotação): o da carteira ou um sorteado na faixa do ativo. */
  fallbackPriceCents: number;
}

export type DemoSimulation =
  | {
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

/** Teto de uma categoria: média dos 3 meses × fator (`null` = teto total do mês). */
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
}

interface Quoted {
  symbol: string;
  name: string;
  type: DemoCatalogEntry["assetType"];
  price: [number, number];
  country: string | null;
}

const QUOTED: Quoted[] = [
  { symbol: "PETR4", name: "Petrobras PN", type: "stock", price: [32, 42], country: "BR" },
  { symbol: "VALE3", name: "Vale ON", type: "stock", price: [55, 72], country: "BR" },
  { symbol: "ITUB4", name: "Itaú Unibanco PN", type: "stock", price: [29, 38], country: "BR" },
  { symbol: "BBAS3", name: "Banco do Brasil ON", type: "stock", price: [22, 30], country: "BR" },
  { symbol: "WEGE3", name: "WEG ON", type: "stock", price: [36, 54], country: "BR" },
  { symbol: "ABEV3", name: "Ambev ON", type: "stock", price: [11, 15], country: "BR" },
  { symbol: "EGIE3", name: "Engie Brasil ON", type: "stock", price: [38, 46], country: "BR" },
  { symbol: "RADL3", name: "Raia Drogasil ON", type: "stock", price: [22, 30], country: "BR" },
  { symbol: "PRIO3", name: "PRIO ON", type: "stock", price: [36, 48], country: "BR" },
  { symbol: "TAEE11", name: "Taesa Unit", type: "unit", price: [32, 38], country: "BR" },
  { symbol: "HGLG11", name: "CSHG Logística", type: "fii", price: [150, 170], country: "BR" },
  { symbol: "MXRF11", name: "Maxi Renda", type: "fii", price: [9, 11], country: "BR" },
  {
    symbol: "KNRI11",
    name: "Kinea Renda Imobiliária",
    type: "fii",
    price: [130, 150],
    country: "BR",
  },
  { symbol: "XPML11", name: "XP Malls", type: "fii", price: [100, 115], country: "BR" },
  { symbol: "BTLG11", name: "BTG Logística", type: "fii", price: [95, 105], country: "BR" },
  { symbol: "BOVA11", name: "iShares Ibovespa", type: "etf", price: [115, 135], country: "BR" },
  { symbol: "IVVB11", name: "iShares S&P 500", type: "etf", price: [300, 380], country: "US" },
  { symbol: "SMAL11", name: "iShares Small Cap", type: "etf", price: [95, 120], country: "BR" },
  { symbol: "AAPL34", name: "Apple BDR", type: "bdr", price: [45, 70], country: "US" },
  { symbol: "MSFT34", name: "Microsoft BDR", type: "bdr", price: [80, 110], country: "US" },
];

interface FixedMeta {
  name: string;
  issuer: string;
  ratePct: string | null;
  rateIndex: DemoPosition["rateIndex"];
  years: number | null;
}

interface Fixed {
  key: string;
  type: InstrumentType;
  assetClass: AssetClass;
  risk: RiskLevel;
  meta: (random: Random) => FixedMeta;
  /** Rentabilidade ao ano (%), para o valor de hoje. */
  yearly: [number, number];
}

const ISSUERS = ["Banco Aurora", "Banco Horizonte", "Banco Litoral", "Banco Serra Azul"];
const GESTORAS = ["Gestora Ipê", "Gestora Cerrado", "Gestora Araucária"];

const FIXED: Fixed[] = [
  {
    key: "selic",
    type: "treasury",
    assetClass: "fixed_income",
    risk: "low",
    yearly: [10, 13],
    meta: (r) => ({
      name: `Tesouro Selic ${2028 + r.int(0, 3)}`,
      issuer: "Tesouro Nacional",
      ratePct: "100",
      rateIndex: "selic",
      years: r.int(2, 5),
    }),
  },
  {
    key: "ipca",
    type: "treasury",
    assetClass: "fixed_income",
    risk: "low",
    yearly: [8, 14],
    meta: (r) => ({
      name: `Tesouro IPCA+ ${2032 + r.int(0, 8)}`,
      issuer: "Tesouro Nacional",
      ratePct: `${r.int(55, 72) / 10}`,
      rateIndex: "ipca",
      years: r.int(6, 14),
    }),
  },
  {
    key: "pre",
    type: "treasury",
    assetClass: "fixed_income",
    risk: "low",
    yearly: [9, 13],
    meta: (r) => ({
      name: `Tesouro Prefixado ${2028 + r.int(0, 4)}`,
      issuer: "Tesouro Nacional",
      ratePct: `${r.int(110, 135) / 10}`,
      rateIndex: "prefixed",
      years: r.int(2, 6),
    }),
  },
  {
    key: "cdb",
    type: "cdb",
    assetClass: "fixed_income",
    risk: "low",
    yearly: [10, 14],
    meta: (r) => {
      const rate = r.pick([100, 102, 105, 110, 115, 120]);
      return {
        name: `CDB ${rate}% do CDI`,
        issuer: r.pick(ISSUERS),
        ratePct: `${rate}`,
        rateIndex: "cdi",
        years: r.int(1, 4),
      };
    },
  },
  {
    key: "lci",
    type: "lci_lca",
    assetClass: "fixed_income",
    risk: "low",
    yearly: [9, 12],
    meta: (r) => {
      const rate = r.pick([88, 90, 93, 95, 97]);
      return {
        name: `${r.pick(["LCI", "LCA"])} ${rate}% do CDI`,
        issuer: r.pick(ISSUERS),
        ratePct: `${rate}`,
        rateIndex: "cdi",
        years: r.int(1, 3),
      };
    },
  },
  {
    key: "deb",
    type: "debenture",
    assetClass: "fixed_income",
    risk: "medium",
    yearly: [10, 15],
    meta: (r) => {
      const company = r.pick(["Energia Verde", "Rodovias do Sul", "Saneamento Norte"]);
      return {
        name: `Debênture ${company} IPCA+`,
        issuer: `${company} SA`,
        ratePct: `${r.int(60, 80) / 10}`,
        rateIndex: "ipca",
        years: r.int(4, 9),
      };
    },
  },
  {
    key: "fdi",
    type: "fund",
    assetClass: "fixed_income",
    risk: "low",
    yearly: [10, 12],
    meta: (r) => ({
      name: `Fundo DI ${r.pick(["Reserva", "Liquidez", "Conservador"])}`,
      issuer: r.pick(GESTORAS),
      ratePct: null,
      rateIndex: null,
      years: null,
    }),
  },
  {
    key: "multi",
    type: "fund",
    assetClass: "alternatives",
    risk: "medium",
    yearly: [-2, 18],
    meta: (r) => ({
      name: `Fundo Multimercado ${r.pick(["Macro", "Equilíbrio", "Horizonte"])}`,
      issuer: r.pick(GESTORAS),
      ratePct: null,
      rateIndex: null,
      years: null,
    }),
  },
  {
    key: "prev",
    type: "pension",
    assetClass: "fixed_income",
    risk: "low",
    yearly: [8, 12],
    meta: (r) => ({
      name: `Previdência ${r.pick(["PGBL", "VGBL"])} ${r.pick(["Moderada", "Conservadora"])}`,
      issuer: r.pick(["Seguradora Bem Estar", "Previdência Futuro"]),
      ratePct: null,
      rateIndex: null,
      years: null,
    }),
  },
];

const VEHICLES = [
  "Onix LT 2021",
  "HB20 Comfort 2022",
  "Corolla XEi 2020",
  "Compass Longitude 2021",
  "Kicks Advance 2023",
  "T-Cross 200 TSI 2022",
];
const DESTINATIONS = [
  "Japão",
  "Portugal",
  "Patagônia",
  "Chapada Diamantina",
  "Fernando de Noronha",
  "Itália",
];

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const pct = (value: number) => (value / 100).toFixed(2);
const byDate = (a: DemoMovement, b: DemoMovement) => a.occurredOn.localeCompare(b.occurredOn);

function quotedPosition(
  random: Random,
  today: string,
  asset: Quoted,
  profile: PortfolioProfile,
): DemoPosition {
  const priceNow = random.reais(asset.price[0], asset.price[1]);
  const movements: DemoMovement[] = [];
  let quantity = 0;
  for (let i = 0, buys = random.int(1, 4); i < buys; i += 1) {
    const qty = Math.max(
      1,
      Math.round((asset.price[1] < 20 ? random.int(50, 400) : random.int(5, 120)) * profile.scale),
    );
    // Preço da compra: até 30% abaixo ou 20% acima do de hoje.
    const price = Math.round(priceNow * (1 + random.int(-30, 20) / 100));
    movements.push({
      kind: "contribution",
      occurredOn: addMonthsToDayKey(today, -random.int(1, Math.max(1, profile.months - 2))),
      amountCents: qty * price,
      quantity: String(qty),
    });
    quantity += qty;
  }
  movements.sort(byDate);
  const bought = [...movements];
  if (movements.length > 1 && random.chance(0.3)) {
    const sold = Math.max(1, Math.floor((quantity * random.int(10, 30)) / 100));
    movements.push({
      kind: "redemption",
      occurredOn: addDaysToDayKey(today, -random.int(3, 25)),
      amountCents: sold * priceNow,
      quantity: String(sold),
    });
    quantity -= sold;
  }
  const boughtQty = bought.reduce((s, m) => s + Number(m.quantity), 0);
  const average = Math.round(bought.reduce((s, m) => s + m.amountCents, 0) / boughtQty);
  return {
    key: asset.symbol,
    instrumentType: asset.type,
    assetClass: asset.type === "fii" ? "real_estate" : "equities",
    risk: asset.type === "fii" ? "medium" : "high",
    name: asset.name,
    symbol: asset.symbol,
    quantity: String(quantity),
    averagePriceCents: average,
    costCents: average * quantity,
    manualValueCents: quantity * priceNow,
    country: asset.country,
    issuer: null,
    ratePct: null,
    rateIndex: null,
    maturesOn: null,
    purchasedOn: movements[0]!.occurredOn,
    movements,
  };
}

function fixedPosition(
  random: Random,
  today: string,
  fixed: Fixed,
  index: number,
  profile: PortfolioProfile,
): DemoPosition {
  const meta = fixed.meta(random);
  const movements: DemoMovement[] = [];
  if (random.chance(0.4)) {
    // Aporte todo mês.
    const each = Math.round(random.reais(200, 1_500) * profile.scale);
    const span = Math.max(2, profile.months - 2);
    for (let i = random.int(Math.min(8, span), span); i >= 1; i -= 1) {
      movements.push({
        kind: "contribution",
        occurredOn: addMonthsToDayKey(today, -i),
        amountCents: each,
        quantity: null,
      });
    }
  } else {
    for (let i = 0, n = random.int(1, 3); i < n; i += 1) {
      movements.push({
        kind: "contribution",
        occurredOn: addMonthsToDayKey(today, -random.int(2, Math.max(2, profile.months - 1))),
        amountCents: Math.round(random.reais(2_000, 25_000) * profile.scale),
        quantity: null,
      });
    }
    movements.sort(byDate);
  }
  const yearly = random.int(fixed.yearly[0], fixed.yearly[1]) / 100;
  const cost = movements.reduce((s, m) => s + m.amountCents, 0);
  // Cada aporte rende pelo tempo que ficou aplicado.
  const value = movements.reduce(
    (s, m) =>
      s + Math.round(m.amountCents * (1 + yearly) ** (daysBetween(m.occurredOn, today) / 365)),
    0,
  );
  return {
    key: `${fixed.key}-${index}`,
    instrumentType: fixed.type,
    assetClass: fixed.assetClass,
    risk: fixed.risk,
    name: meta.name,
    symbol: null,
    quantity: "1",
    averagePriceCents: cost,
    costCents: cost,
    manualValueCents: value,
    country: "BR",
    issuer: meta.issuer,
    ratePct: meta.ratePct,
    rateIndex: meta.rateIndex,
    maturesOn:
      meta.years === null ? null : addMonthsToDayKey(today, meta.years * 12 + random.int(0, 11)),
    purchasedOn: movements[0]!.occurredOn,
    movements,
  };
}

function belongingsFor(random: Random, today: string, profile: PortfolioProfile): DemoBelonging[] {
  if (profile.belongings === "none") return [];
  const homeValue =
    Math.round(random.int(380, 950) * Math.min(Math.max(profile.scale, 0.6), 2.5)) * 100_000;
  const out: DemoBelonging[] = [
    {
      kind: "real_estate",
      name: random.pick(["Apartamento", "Apartamento no centro", "Casa"]),
      valueCents: homeValue,
      valueDate: addMonthsToDayKey(today, -random.int(1, 8)),
      debtCents: random.chance(profile.homeDebt)
        ? Math.round((homeValue * random.int(25, 60)) / 100)
        : null,
    },
    {
      kind: "vehicle",
      name: random.pick(VEHICLES),
      valueCents: random.int(55, 165) * 100_000,
      valueDate: addMonthsToDayKey(today, -random.int(0, 5)),
      debtCents: random.chance(0.35) ? random.int(10, 45) * 100_000 : null,
    },
  ];
  if (profile.belongings === "home-only") return out.slice(0, 1);
  if (random.chance(0.5)) {
    const name = random.pick([
      "Casa na praia",
      "Terreno no interior",
      "Moto CB 500",
      "Sala comercial",
    ]);
    out.push({
      kind: name.startsWith("Moto") ? "vehicle" : "real_estate",
      name,
      valueCents: random.int(25, 420) * 100_000,
      valueDate: addMonthsToDayKey(today, -random.int(2, 10)),
      debtCents: null,
    });
  }
  return out;
}

/** Quanto da posição ainda é da pessoa nesse dia: 1 até o resgate, menos o que vendeu depois. */
function keptShare({ movements }: DemoPosition, day: string): number {
  const quantityOf = (kind: DemoMovement["kind"]) =>
    movements
      .filter((movement) => movement.kind === kind && movement.occurredOn <= day)
      .reduce((sum, movement) => sum + Number(movement.quantity ?? 0), 0);
  const sold = quantityOf("redemption");
  return sold === 0 ? 1 : 1 - sold / quantityOf("contribution");
}

interface SnapshotInput {
  random: Random;
  today: string;
  positions: DemoPosition[];
  belongings: DemoBelonging[];
  months: number;
}

/** Fotos diárias até ontem: cada aporte cresce em linha reta até o valor de hoje, com oscilação. */
function snapshotsFor({
  random,
  today,
  positions,
  belongings,
  months,
}: SnapshotInput): DemoSnapshot[] {
  const belongingsNet = belongings.reduce((s, b) => s + b.valueCents - (b.debtCents ?? 0), 0);
  const debt = belongings.reduce((s, b) => s + (b.debtCents ?? 0), 0);
  const snapshots: DemoSnapshot[] = [];
  for (let back = Math.round(months * 30.4); back >= 1; back -= 1) {
    const day = addDaysToDayKey(today, -back);
    let invested = 0;
    let cost = 0;
    for (const position of positions) {
      const kept = keptShare(position, day);
      const ratio = position.manualValueCents / Math.max(position.costCents, 1);
      for (const movement of position.movements) {
        if (movement.kind !== "contribution" || movement.occurredOn > day) continue;
        const held = daysBetween(movement.occurredOn, day);
        const span = Math.max(daysBetween(movement.occurredOn, today), 1);
        const drift = 1 + (ratio - 1) * (held / span);
        const noise = position.symbol ? 1 + (random.next() - 0.5) * 0.04 : 1;
        invested += Math.round(movement.amountCents * kept * drift * noise);
        cost += Math.round(movement.amountCents * kept);
      }
    }
    // O financiamento cai um pouco a cada mês até o saldo de hoje.
    const net = belongingsNet - Math.round((back / 30) * (debt / 240));
    snapshots.push({
      snapshotDate: day,
      investedValueCents: invested,
      costCents: cost,
      belongingsNetCents: net,
      totalCents: invested + net,
    });
  }
  return snapshots;
}

const RISK_ANSWERS: Record<NonNullable<PortfolioProfile["risk"]>, Record<string, string>> = {
  // 11 pontos.
  conservative: {
    goal: "protect",
    horizon: "1_3y",
    drawdown: "sell_all",
    experience: "fixed_income",
    savings_rate: "lt_10",
    liquidity: "small_part",
  },
  // 18 pontos.
  moderate: {
    goal: "monthly_income",
    horizon: "3_10y",
    drawdown: "hold",
    experience: "funds_some_stocks",
    savings_rate: "10_25",
    liquidity: "small_part",
  },
  // 24 pontos.
  bold: {
    goal: "long_term_growth",
    horizon: "gt_10y",
    drawdown: "buy_more",
    experience: "diversified",
    savings_rate: "gt_25",
    liquidity: "has_reserve",
  },
};

export function generateDemoPortfolio(
  today: string,
  random: Random,
  profile: PortfolioProfile = DEFAULT_PORTFOLIO_PROFILE,
): DemoPortfolioData {
  const quoted = random
    .sample(QUOTED, random.int(profile.quotedCount[0], profile.quotedCount[1]))
    .map((asset) => quotedPosition(random, today, asset, profile));
  const fixed = random
    .sample(FIXED, random.int(profile.fixedCount[0], profile.fixedCount[1]))
    .map((kind, i) => fixedPosition(random, today, kind, i, profile));
  const positions = [...fixed, ...quoted];
  // Metas e simulações crescem e encolhem com o patrimônio da pessoa.
  const ctx: PlanContext = {
    random,
    today,
    profile,
    wealth: Math.min(Math.max(profile.scale, 0.25), 3),
  };
  const belongings = belongingsFor(random, today, profile);
  const { goals, trip } = goalsFor(ctx, fixed);
  return {
    catalog: QUOTED.map((a) => ({ symbol: a.symbol, name: a.name, assetType: a.type })),
    positions,
    belongings,
    goals,
    priceAlerts: priceAlertsFor(ctx, quoted),
    simulations: simulationsFor(ctx, trip),
    budgets: budgetsFor(ctx),
    ...profileAndRatesFor(ctx),
    snapshots: snapshotsFor({ random, today, positions, belongings, months: profile.months }),
  };
}

/** O que as metas, os alertas, as simulações e os tetos usam para sortear. */
interface PlanContext {
  random: Random;
  today: string;
  profile: PortfolioProfile;
  /** Multiplicador dos valores, pelo tamanho da carteira. */
  wealth: number;
}

/** A viagem aparece na meta e na simulação de mesmo nome. */
interface PlannedTrip {
  name: string;
  targetCents: number;
  savedCents: number;
}

/** Reserva de emergência, viagem, imóvel, outra e uma já atingida. */
function goalsFor(
  { random, today, profile, wealth }: PlanContext,
  fixed: DemoPosition[],
): { goals: DemoGoal[]; trip: PlannedTrip } {
  // Reserva: as posições de liquidez (Selic, Fundo DI, CDB); a meta fica um pouco acima delas.
  const reserve = fixed.filter((p) => /Selic|Fundo DI|CDB/.test(p.name)).slice(0, 2);
  const reserveCents = reserve.reduce((sum, position) => sum + position.manualValueCents, 0);
  const reserveTarget =
    Math.round((reserveCents * (1 + random.int(10, 60) / 100)) / 100_000) * 100_000;
  const name = `Viagem para ${random.pick(DESTINATIONS)}`;
  const targetCents = Math.round(random.int(18, 45) * wealth) * 100_000;
  const trip: PlannedTrip = {
    name,
    targetCents,
    savedCents: Math.round((targetCents * random.int(15, 70)) / 100),
  };
  const doneTarget = Math.max(1, Math.round(random.int(5, 20) * wealth)) * 100_000;
  const allGoals: DemoGoal[] = [
    reserve.length > 0
      ? {
          name: "Reserva de emergência",
          targetCents: Math.max(reserveTarget, 100_000),
          targetDate: addMonthsToDayKey(today, random.int(6, 18)),
          progress: { source: "positions", positions: reserve.map((p) => p.key) },
          simulation: null,
        }
      : {
          name: "Reserva de emergência",
          targetCents: random.int(20, 60) * 100_000,
          targetDate: addMonthsToDayKey(today, 12),
          progress: { source: "manual", currentCents: random.int(5, 15) * 100_000 },
          simulation: null,
        },
    {
      name: trip.name,
      targetCents: trip.targetCents,
      targetDate: addMonthsToDayKey(today, random.int(8, 30)),
      progress: { source: "manual", currentCents: trip.savedCents },
      simulation: trip.name,
    },
    {
      name: random.pick(["Entrada do apartamento novo", "Casa própria", "Entrada da casa"]),
      targetCents: Math.round(random.int(80, 220) * wealth) * 100_000,
      targetDate: addMonthsToDayKey(today, random.int(36, 84)),
      progress: {
        source: "manual",
        currentCents: Math.round(random.int(8, 40) * wealth) * 100_000,
      },
      simulation: null,
    },
    {
      name: random.pick([
        "Troca de carro",
        "Pós-graduação",
        "Reforma da cozinha",
        "Casamento",
        "Intercâmbio",
      ]),
      targetCents: Math.max(1, Math.round(random.int(15, 90) * wealth)) * 100_000,
      targetDate: addMonthsToDayKey(today, random.int(10, 40)),
      progress: {
        source: "manual",
        currentCents: Math.round(random.int(1, 20) * wealth) * 100_000,
      },
      simulation: null,
    },
    // Uma meta já atingida.
    {
      name: random.pick(["Notebook novo", "Curso de inglês", "Bicicleta", "Celular novo"]),
      targetCents: doneTarget,
      targetDate: addMonthsToDayKey(today, random.int(1, 4)),
      progress: { source: "manual", currentCents: doneTarget + random.int(0, 3) * 10_000 },
      simulation: null,
    },
  ];

  return { goals: allGoals.slice(0, profile.goals), trip };
}

/** Três ativos da carteira e dois de olho; o primeiro já disparou. */
function priceAlertsFor(
  { random, profile }: PlanContext,
  quoted: DemoPosition[],
): DemoPriceAlert[] {
  const held = quoted.map((p) => p.symbol!);
  const watch = random
    .sample(
      QUOTED.filter((a) => !held.includes(a.symbol)),
      2,
    )
    .map((a) => a.symbol);
  if (profile.priceAlerts === 0) return [];
  return [...random.sample(held, 3), ...watch].slice(0, profile.priceAlerts).map((symbol, i) => {
    const sell = random.chance(0.4);
    const position = quoted.find((p) => p.symbol === symbol);
    const asset = QUOTED.find((a) => a.symbol === symbol)!;
    return {
      symbol,
      direction: sell ? "sell" : "buy",
      factor: sell ? 1 + random.int(4, 18) / 100 : 1 - random.int(4, 18) / 100,
      triggered: i === 0,
      fallbackPriceCents: position
        ? Math.round(position.manualValueCents / Number(position.quantity))
        : random.reais(asset.price[0], asset.price[1]),
    };
  });
}

function simulationsFor(
  { random, profile, wealth }: PlanContext,
  trip: PlannedTrip,
): DemoSimulation[] {
  const age = random.int(profile.age[0], profile.age[1]);
  const retireAt = Math.min(age + random.int(20, 30), 75);
  const income = (cents: number) => Math.round(cents * wealth);
  const simulations: DemoSimulation[] = [
    {
      kind: "retirement",
      name: `Aposentadoria aos ${retireAt}`,
      input: {
        currentAge: age,
        retirementAge: retireAt,
        monthlyContributionCents: income(random.int(5, 30) * 10_000),
        desiredMonthlyIncomeCents: income(random.int(6, 20) * 100_000),
      },
    },
    {
      kind: "goal",
      name: trip.name,
      input: {
        targetCents: trip.targetCents,
        months: random.int(12, 30),
        initialCents: trip.savedCents,
        monthlyContributionCents: income(random.int(3, 15) * 10_000),
      },
    },
    {
      kind: "spending_cut",
      name: random.pick(["Menos delivery", "Menos corridas de app", "Cortar um streaming"]),
      input: {
        monthlyAmountCents: random.int(8, 45) * 1_000,
        months: random.pick([6, 12, 24]),
        description: random.pick(["delivery", "corridas de app", "streaming"]),
      },
    },
    {
      kind: "goal",
      name: random.pick(["Carro à vista", "Fundo para o bebê", "Ano sabático"]),
      input: {
        targetCents: random.int(40, 150) * 100_000,
        months: random.int(24, 72),
        initialCents: random.int(0, 20) * 100_000,
        monthlyContributionCents: income(random.int(5, 30) * 10_000),
      },
    },
  ];
  return simulations.slice(0, profile.simulations);
}

/** O teto total do mês e os de algumas categorias. */
function budgetsFor({ random, profile }: PlanContext): DemoBudgetRule[] {
  const budgetCategories = random.sample(
    [
      "food",
      "transport",
      "leisure",
      "shopping",
      "health",
      "subscriptions",
      "personal_care",
      "pets",
    ],
    random.int(5, 7),
  );
  const budgets: DemoBudgetRule[] = [
    { categoryId: null, factor: random.int(100, 115) / 100 },
    // Um teto apertado (vai passar), os outros perto do limite ou folgados.
    ...budgetCategories.map((categoryId, i) => ({
      categoryId,
      factor: i === 0 ? random.int(75, 90) / 100 : random.int(95, 140) / 100,
    })),
  ];
  return budgets.slice(0, profile.budgets);
}

/** As respostas do questionário e as taxas de referência. */
function profileAndRatesFor({
  random,
  today,
  profile,
}: PlanContext): Pick<DemoPortfolioData, "investorProfileAnswers" | "referenceRates"> {
  const yesterday = addDaysToDayKey(today, -1);
  const cdi = random.int(1300, 1500);
  return {
    investorProfileAnswers: profile.risk
      ? RISK_ANSWERS[profile.risk]
      : {
          horizon: random.pick(["1_3y", "3_10y", "gt_10y"]),
          goal: random.pick(["save_for_goal", "monthly_income", "long_term_growth"]),
          drawdown: random.pick(["sell_part", "hold", "buy_more"]),
          experience: random.pick(["fixed_income", "funds_some_stocks", "diversified"]),
          liquidity: random.pick(["more_than_half", "small_part", "has_reserve"]),
          savings_rate: random.pick(["lt_10", "10_25", "gt_25"]),
        },
    referenceRates: [
      { series: "cdi", valuePct: pct(cdi), referenceDate: yesterday },
      { series: "selic_target", valuePct: pct(cdi + 10), referenceDate: yesterday },
      {
        series: "ipca_12m",
        valuePct: pct(random.int(380, 560)),
        referenceDate: `${addMonthsToDayKey(today, -2).slice(0, 7)}-01`,
      },
    ],
  };
}
