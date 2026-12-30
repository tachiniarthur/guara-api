/**
 * Instrumentos das posições de investimento e os padrões de classe, risco e país que o
 * cadastro sugere quando o usuário não informa. Os padrões são PROVISÓRIOS (decisão de
 * produto): o usuário sempre pode trocar.
 *
 * TS puro, sem Nest.
 */
import type { AssetClass } from "./asset-classes";

export const INSTRUMENT_TYPES = [
  "stock",
  "unit",
  "fii",
  "etf",
  "bdr",
  "crypto",
  "fund",
  "cdb",
  "lci_lca",
  "treasury",
  "debenture",
  "savings",
  "pension",
  "other",
] as const;
export type InstrumentType = (typeof INSTRUMENT_TYPES)[number];

export const INSTRUMENT_LABELS: Record<InstrumentType, string> = {
  stock: "Ação",
  unit: "Unit",
  fii: "Fundo imobiliário",
  etf: "ETF",
  bdr: "BDR",
  crypto: "Criptomoeda",
  fund: "Fundo de investimento",
  cdb: "CDB",
  lci_lca: "LCI/LCA",
  treasury: "Tesouro Direto",
  debenture: "Debênture",
  savings: "Poupança",
  pension: "Previdência",
  other: "Outro",
};

/** Nome curto do instrumento nas telas, onde o oficial não cabe ou confunde. */
export const INSTRUMENT_SHORT_LABELS: Record<InstrumentType, string> = {
  ...INSTRUMENT_LABELS,
  crypto: "Cripto",
  treasury: "Título público",
};

const ACRONYMS: ReadonlySet<InstrumentType> = new Set(["etf", "bdr", "cdb", "lci_lca"]);

/** Nome do instrumento no meio de uma frase: minúsculo, menos as siglas e o Tesouro Direto. */
export function instrumentLabelInSentence(type: InstrumentType): string {
  const label = INSTRUMENT_LABELS[type];
  return ACRONYMS.has(type) || type === "treasury" ? label : label.toLowerCase();
}

/** Instrumentos negociados com ticker: o valor vem da cotação do catálogo. */
export const QUOTED_INSTRUMENTS: ReadonlySet<InstrumentType> = new Set([
  "stock",
  "unit",
  "fii",
  "etf",
  "bdr",
  "crypto",
]);

export const RISK_LEVELS = ["low", "medium", "high"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const RISK_LABELS: Record<RiskLevel, string> = {
  low: "Baixo",
  medium: "Médio",
  high: "Alto",
};

interface InstrumentDefaults {
  assetClass: AssetClass | null;
  risk: RiskLevel | null;
  /** ISO 3166-1 alfa-2, ou `null` (sem país definido). */
  country: string | null;
}

/** PROVISÓRIO. `null` = o usuário precisa escolher (não dá para adivinhar). */
export const INSTRUMENT_DEFAULTS: Record<InstrumentType, InstrumentDefaults> = {
  stock: { assetClass: "equities", risk: "high", country: "BR" },
  unit: { assetClass: "equities", risk: "high", country: "BR" },
  fii: { assetClass: "real_estate", risk: "medium", country: "BR" },
  // ETF da B3 pode seguir índice de fora (ex.: S&P 500); BDR é empresa estrangeira.
  etf: { assetClass: "equities", risk: "high", country: null },
  bdr: { assetClass: "equities", risk: "high", country: null },
  crypto: { assetClass: "alternatives", risk: "high", country: null },
  fund: { assetClass: null, risk: "medium", country: null },
  cdb: { assetClass: "fixed_income", risk: "low", country: "BR" },
  lci_lca: { assetClass: "fixed_income", risk: "low", country: "BR" },
  treasury: { assetClass: "fixed_income", risk: "low", country: "BR" },
  debenture: { assetClass: "fixed_income", risk: "medium", country: "BR" },
  savings: { assetClass: "fixed_income", risk: "low", country: "BR" },
  pension: { assetClass: "fixed_income", risk: "medium", country: "BR" },
  other: { assetClass: null, risk: null, country: null },
};
