import { dayKeyInSaoPaulo } from "@/shared/dates";
import { dateLabel, dayLabel, moneyLabel, percentLabel, quantityLabel } from "@/shared/format";
import {
  ASSET_CLASS_LABELS,
  INSTRUMENT_SHORT_LABELS,
  RISK_LABELS,
  exchangeLabel,
} from "@/shared/portfolio";
import type {
  AssetDetailResponse,
  LabeledValue,
  Position,
  PositionDetailsResponse,
  Quote,
} from "@/shared/schemas";
import { positionShortName, toNumber } from "./position-item";
import { sharpeLabel } from "./position-market.mapper";

/** Os dados de mercado, ou por que eles não vieram. */
export type MarketSource =
  | { status: "included"; market: AssetDetailResponse }
  | { status: "not_applicable" | "plan_limit" | "unavailable"; market: null };

const SOURCE_NOTES: Record<MarketSource["status"], string> = {
  included: "Dados da sua posição e, quando o ativo tem ticker, da fonte de mercado.",
  not_applicable: "Dados da sua posição e, quando o ativo tem ticker, da fonte de mercado.",
  plan_limit:
    "A cotação e os dados de negociação fazem parte de outro plano; aqui ficam só os dados da sua posição.",
  unavailable: "Não deu para carregar a cotação agora; aqui ficam só os dados da sua posição.",
};

const RATE_INDEX_LABELS: Partial<Record<NonNullable<Position["rateIndex"]>, string>> = {
  cdi: "CDI",
  selic: "Selic",
  ipca: "IPCA",
  igpm: "IGP-M",
};

const rateFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });

/** As fichas da posição e do ativo, só com os campos que têm valor. */
export function toPositionDetails(
  position: Position,
  { status, market }: MarketSource,
): PositionDetailsResponse {
  const sections = [
    { title: "Identificação", items: identityItems(position, market) },
    { title: "Negociação", items: tradingItems(position, market?.quote ?? null) },
    { title: "Custos", items: costItems(position) },
    { title: "Risco", items: riskItems(position, market) },
  ];
  return {
    name: positionShortName(position),
    description: position.symbol ? position.name : INSTRUMENT_SHORT_LABELS[position.instrumentType],
    sections: sections.filter(({ items }) => items.length > 0),
    sourceNote: SOURCE_NOTES[status],
  };
}

function identityItems(position: Position, market: AssetDetailResponse | null): LabeledValue[] {
  return knownItems([
    ["Nome", position.name],
    ["Ticker", position.symbol],
    ["Nome completo", market?.asset.longName],
    ["Tipo", INSTRUMENT_SHORT_LABELS[position.instrumentType]],
    ["Classe", ASSET_CLASS_LABELS[position.assetClass]],
    ["Setor", market?.asset.sector],
    ["Emissor", position.issuer],
    ["Origem", position.source === "manual" ? "Cadastro manual" : "Open Finance"],
  ]);
}

function tradingItems(position: Position, quote: Quote | null): LabeledValue[] {
  return knownItems([
    ["Bolsa", position.symbol && exchangeLabel(position.micCode)],
    ["Moeda", position.currency === "BRL" ? null : position.currency],
    ["Cotação", quote?.priceCents ? moneyLabel(quote.priceCents) : null],
    ["Mínima e máxima do dia", rangeLabel(quote?.dayLowCents, quote?.dayHighCents)],
    ["Faixa de 52 semanas", rangeLabel(quote?.week52LowCents, quote?.week52HighCents)],
    ["Cotação de", quote?.quotedAt && dateLabel(quote.quotedAt, "dd/MM/yyyy 'às' HH:mm")],
    ["Taxa", rateLabel(position)],
    ["Emissão", position.issuedOn && dayLabel(position.issuedOn)],
    ["Vencimento", position.maturesOn && dayLabel(position.maturesOn)],
  ]);
}

function costItems(position: Position): LabeledValue[] {
  return knownItems([
    ["Quantidade", position.symbol && quantityLabel(position.quantity)],
    ["Preço médio", position.symbol && moneyLabel(position.averagePriceCents)],
    ["Custo total", moneyLabel(position.costCents)],
    ["Valor hoje", position.valueCents === null ? null : moneyLabel(position.valueCents)],
    ["Data da aplicação", position.purchasedOn && dayLabel(position.purchasedOn)],
    ["Cadastrada em", dayLabel(dayKeyInSaoPaulo(new Date(position.createdAt)))],
  ]);
}

function riskItems(position: Position, market: AssetDetailResponse | null): LabeledValue[] {
  const lastYear = market?.performance.find(({ period }) => period === "1y");
  return knownItems([
    ["Risco na carteira", RISK_LABELS[position.risk]],
    [
      "Volatilidade em 12 meses",
      lastYear?.volatilityPct && percentLabel(toNumber(lastYear.volatilityPct)),
    ],
    ["Sharpe em 12 meses", lastYear?.sharpe && sharpeLabel(lastYear.sharpe)],
  ]);
}

/** "110% do CDI", "IPCA + 6,2% a.a.", "12,5% a.a."; `null` sem taxa. */
export function rateLabel({
  ratePct,
  rateIndex,
  fixedAnnualRatePct,
}: Pick<Position, "ratePct" | "rateIndex" | "fixedAnnualRatePct">): string | null {
  const fixed = fixedAnnualRatePct && `${rateNumber(fixedAnnualRatePct)}% a.a.`;
  if (rateIndex === "prefixed") return fixed ?? (ratePct && `${rateNumber(ratePct)}% a.a.`);
  const index = rateIndex && RATE_INDEX_LABELS[rateIndex];
  if (!index) return fixed;
  // Inflação soma com a parte fixa; CDI e Selic são uma porcentagem do índice.
  if (fixed && (rateIndex === "ipca" || rateIndex === "igpm")) return `${index} + ${fixed}`;
  if (ratePct) return `${rateNumber(ratePct)}% do ${index}${fixed ? ` + ${fixed}` : ""}`;
  return fixed;
}

function rateNumber(decimal: string): string {
  return rateFormat.format(Number(decimal));
}

function rangeLabel(
  lowCents: number | null | undefined,
  highCents: number | null | undefined,
): string | null {
  return lowCents && highCents ? `${moneyLabel(lowCents)} a ${moneyLabel(highCents)}` : null;
}

function knownItems(items: [string, string | null | undefined][]): LabeledValue[] {
  return items.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}
