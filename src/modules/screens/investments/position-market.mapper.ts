import {
  EMPTY_LABEL,
  changeDirection,
  countLabel,
  dateLabel,
  dayLabel,
  joinWithAnd,
  moneyLabel,
  moneyValue,
  percentChange,
  percentLabel,
  signedPercentLabel,
} from "@/shared/format";
import type {
  AssetDetailResponse,
  HistoryResponse,
  MarketHistoryRange,
  PerformancePeriod,
  PositionHistoryResponse,
  PositionMarketResponse,
  Quote,
} from "@/shared/schemas";
import { toNumber } from "./position-item";

const RANGE_LABELS: Record<MarketHistoryRange, string> = {
  "1mo": "1 mês",
  "3mo": "3 meses",
  "6mo": "6 meses",
  "1y": "1 ano",
  "5y": "5 anos",
};

const PERFORMANCE_LABELS: Record<PerformancePeriod, string> = {
  "1mo": "1 mês",
  "3mo": "3 meses",
  "6mo": "6 meses",
  "1y": "12 meses",
};

const COVERAGE_LABELS: Record<AssetDetailResponse["dataPlanLimits"][number], string> = {
  dividends: "proventos",
  fundamentals: "dados do balanço",
  long_history: "histórico longo",
};

const perShareFormat = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

/** Cotação, desempenho, balanço e proventos do ativo de uma posição. */
export function toPositionMarket(market: AssetDetailResponse): PositionMarketResponse {
  const { quote } = market;
  return {
    sector: market.asset.sector,
    price: moneyValue(quote.priceCents),
    dayChange: percentChange(toNumber(quote.changePercent)),
    quotedLabel: quote.quotedAt && dateLabel(quote.quotedAt, "dd/MM 'às' HH:mm"),
    week52: toWeek52(quote),
    performance: market.performance.map((row) => ({
      period: PERFORMANCE_LABELS[row.period],
      returnRate: signedPercentLabel(toNumber(row.returnPct)),
      cdi: signedPercentLabel(toNumber(row.cdiPct)),
      volatility: percentLabel(toNumber(row.volatilityPct)),
      sharpe: sharpeLabel(row.sharpe),
    })),
    balanceSheet: toBalanceSheet(market.fundamentals),
    dividends: toDividends(market.dividends),
    dividendsNote: dividendsNote(market),
    corporateEvents: toCorporateEvents(market.corporateEvents),
    coverageNote: coverageNote(market.dataPlanLimits),
  };
}

/** O gráfico de fechamento, com a variação, a máxima e a mínima do período. */
export function toPositionHistory(
  history: HistoryResponse,
  performance: AssetDetailResponse["performance"],
): PositionHistoryResponse {
  const range = history.requestedRange;
  const pattern = range === "5y" ? "MM/yy" : "dd/MM";
  const closes = history.points.flatMap(({ date, closeCents }) =>
    closeCents === null ? [] : [{ date, closeCents }],
  );
  const prices = closes.map(({ closeCents }) => closeCents);
  const first = prices.at(0) ?? null;
  const last = prices.at(-1) ?? null;
  return {
    range,
    description:
      `Fechamento de ${history.symbol} em ${RANGE_LABELS[range]}: ` +
      `de ${moneyLabel(first)} para ${moneyLabel(last)}`,
    points: closes.map(({ date, closeCents }) => ({ label: dayLabel(date, pattern), closeCents })),
    limitNote: history.limitedByPlan
      ? `A fonte de dados só cobre ${servedRangeLabel(history.range)}.`
      : null,
    stats: toHistoryStats(prices, performance.find(({ period }) => period === range)?.cdiPct),
  };
}

export function sharpeLabel(sharpe: string | null): string {
  return sharpe === null ? EMPTY_LABEL : Number(sharpe).toFixed(2).replace(".", ",");
}

function toHistoryStats(
  prices: number[],
  cdiPct: string | null | undefined,
): PositionHistoryResponse["stats"] {
  const [first] = prices;
  const last = prices.at(-1);
  if (first === undefined || last === undefined || prices.length < 2) return null;
  const change = first === 0 ? null : ((last - first) / first) * 100;
  return {
    change: {
      value: change,
      formatted: signedPercentLabel(change),
      direction: changeDirection(change),
    },
    cdiLabel: cdiPct ? `CDI ${signedPercentLabel(Number(cdiPct))}` : null,
    highest: moneyValue(Math.max(...prices)),
    lowest: moneyValue(Math.min(...prices)),
  };
}

function servedRangeLabel(range: string): string {
  return isKnownRange(range) ? RANGE_LABELS[range] : "um período menor";
}

function isKnownRange(range: string): range is MarketHistoryRange {
  return range in RANGE_LABELS;
}

function toWeek52(quote: Quote): PositionMarketResponse["week52"] {
  const { priceCents, week52LowCents: low, week52HighCents: high } = quote;
  if (priceCents === null || low === null || high === null) return null;
  // Sem variação no ano, a marca fica no meio da faixa.
  const position = high === low ? 50 : ((priceCents - low) / (high - low)) * 100;
  return {
    lowest: moneyValue(low),
    highest: moneyValue(high),
    positionPct: Math.min(100, Math.max(0, position)),
  };
}

function toBalanceSheet(
  fundamentals: AssetDetailResponse["fundamentals"],
): PositionMarketResponse["balanceSheet"] {
  if (!fundamentals) return null;
  return {
    caption: `Último balanço anual, de ${dayLabel(fundamentals.endDate)}`,
    items: [
      { label: "Ativos totais", value: moneyLabel(fundamentals.totalAssetsCents) },
      { label: "Passivos totais", value: moneyLabel(fundamentals.totalLiabilitiesCents) },
      { label: "Patrimônio líquido", value: moneyLabel(fundamentals.equityCents) },
      { label: "Caixa", value: moneyLabel(fundamentals.cashCents) },
    ],
  };
}

function toDividends(
  dividends: AssetDetailResponse["dividends"],
): PositionMarketResponse["dividends"] {
  if (!dividends) return null;
  return {
    countLabel: countLabel(dividends.last12Months.length, "pagamento", "pagamentos"),
    perShare: perShareLabel(dividends.totalPerShare),
    yieldLabel: percentLabel(toNumber(dividends.dividendYieldPct)),
    items: dividends.last12Months.map((payment) => ({
      label: payment.label,
      value: perShareLabel(payment.ratePerShare),
      detail:
        `data com ${optionalDayLabel(payment.lastDatePrior)} · ` +
        `pagamento ${optionalDayLabel(payment.paymentDate)}`,
    })),
  };
}

function dividendsNote({ dividends, dataPlanLimits }: AssetDetailResponse): string {
  if (dataPlanLimits.includes("dividends")) {
    return "A fonte de dados não cobre os proventos deste ativo.";
  }
  return dividends
    ? "Nenhum provento nos últimos 12 meses."
    : "Sem proventos informados pela fonte de dados.";
}

function toCorporateEvents(
  events: AssetDetailResponse["corporateEvents"],
): PositionMarketResponse["corporateEvents"] {
  return (events ?? []).map((event) => ({
    label: event.label,
    description: event.description,
    dateLabel: optionalDayLabel(event.exDate ?? event.lastDatePrior),
    factorLabel: `fator ${event.factor.replace(".", ",")}`,
  }));
}

function coverageNote(limits: AssetDetailResponse["dataPlanLimits"]): string | null {
  if (limits.length === 0) return null;
  const missing = joinWithAnd(limits.map((limit) => COVERAGE_LABELS[limit]));
  return `A fonte de dados não cobre ${missing} deste ativo no plano atual dela.`;
}

/** Valor por cota: abaixo de R$ 1, com até quatro casas ("R$ 0,4716"). */
function perShareLabel(decimal: string): string {
  const value = Number(decimal);
  return value < 1 ? perShareFormat.format(value) : moneyLabel(Math.round(value * 100));
}

function optionalDayLabel(day: string | null): string {
  return day ? dayLabel(day) : EMPTY_LABEL;
}
