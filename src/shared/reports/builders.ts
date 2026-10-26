/**
 * Conteúdo de cada relatório (E14) a partir do que os services já devolvem: CSV e PDF. Os
 * números vêm prontos dos services (E06 e carteira); aqui só se escolhem colunas e formatos.
 * TS puro, sem Nest.
 */
import { ASSET_CLASS_LABELS } from "../portfolio/asset-classes";
import { formatBRL } from "../money/money";
import type {
  AllocationResponse,
  InvestmentSummaryResponse,
  Position,
  SpendingSummaryResponse,
} from "../schemas";
import type { TransactionDirection, TransactionKind } from "../spending";
import { type CsvColumn, brDate, decimalComma, reais, toCsv } from "./csv";
import type { PdfReport } from "./pdf";

const EMPTY = "—";

export const TRANSACTION_KIND_LABELS: Record<TransactionKind, string> = {
  purchase: "Compra",
  transfer_own: "Transferência entre contas",
  card_bill_payment: "Pagamento de fatura",
  refund: "Estorno",
  fee: "Tarifa",
  income: "Receita",
  other: "Outro",
};

const MONTH_NAMES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "2026-10" → "outubro de 2026". */
export const monthLabel = (month: string): string =>
  `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} de ${month.slice(0, 4)}`;

/** Data e hora em São Paulo: "23/10/2026 às 12:05". */
export function brDateTime(date: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  ) as Record<string, string>;
  return `${parts.day}/${parts.month}/${parts.year} às ${parts.hour}:${parts.minute}`;
}

const pctText = (value: string | null) => (value === null ? EMPTY : `${decimalComma(value)}%`);
const brl = (cents: number | null) => (cents === null ? EMPTY : formatBRL(cents));

const FOOTER =
  "Gerado pelo Guará com os dados que você conectou e informou. Valores em reais; datas no " +
  "horário de Brasília. Não é recomendação de investimento.";

// --- Extrato de lançamentos --------------------------------------------------------------------

export interface StatementRow {
  occurredOn: string;
  description: string;
  merchantName: string | null;
  categoryName: string | null;
  accountName: string | null;
  kind: TransactionKind;
  direction: TransactionDirection;
  amountCents: number;
}

/** Extrato em CSV: saída negativa, entrada positiva. */
export function statementCsv(rows: StatementRow[]): Buffer {
  const columns: CsvColumn[] = [
    { header: "Data", kind: "value" },
    { header: "Descrição", kind: "text" },
    { header: "Estabelecimento", kind: "text" },
    { header: "Categoria", kind: "text" },
    { header: "Conta", kind: "text" },
    { header: "Tipo", kind: "text" },
    { header: "Valor (R$)", kind: "value" },
  ];
  return toCsv(
    columns,
    rows.map((row) => [
      brDate(row.occurredOn),
      row.description,
      row.merchantName,
      row.categoryName,
      row.accountName,
      TRANSACTION_KIND_LABELS[row.kind],
      reais(row.direction === "debit" ? -row.amountCents : row.amountCents),
    ]),
  );
}

// --- Relatório mensal de gastos ----------------------------------------------------------------

/** Gasto por categoria (e subcategoria) do mês, com a parte e a média dos 3 meses. */
export function monthlySpendingCsv(summary: SpendingSummaryResponse): Buffer {
  const columns: CsvColumn[] = [
    { header: "Mês", kind: "value" },
    { header: "Categoria", kind: "text" },
    { header: "Subcategoria", kind: "text" },
    { header: "Gasto (R$)", kind: "value" },
    { header: "Parte do mês (%)", kind: "value" },
    { header: "Média 3 meses (R$)", kind: "value" },
    { header: "Variação (%)", kind: "value" },
  ];
  const rows = summary.categories.flatMap((category) => [
    [
      summary.month,
      category.name,
      null,
      reais(category.spentCents),
      decimalComma(category.sharePct),
      category.averageCents === null ? null : reais(category.averageCents),
      decimalComma(category.changePct),
    ],
    ...category.subcategories.map((sub) => [
      summary.month,
      category.name,
      sub.name,
      reais(sub.spentCents),
      null,
      null,
      null,
    ]),
  ]);
  if (summary.spentCents !== null) {
    rows.push([summary.month, "Total", null, reais(summary.spentCents), "100,00", null, null]);
  }
  return toCsv(columns, rows);
}

export function monthlySpendingPdf(summary: SpendingSummaryResponse, generatedAt: Date): PdfReport {
  return {
    title: "Relatório mensal de gastos",
    subtitle: `${monthLabel(summary.month)} · gerado em ${brDateTime(generatedAt)}`,
    highlights: summary.hasAccounts
      ? [
          `Gasto no mês: ${brl(summary.spentCents)}`,
          `Receita no mês: ${brl(summary.incomeCents)}`,
          `Saldo (receita − gasto): ${brl(summary.balanceCents)}`,
        ]
      : ["Nenhum banco conectado: ainda não há gastos para mostrar."],
    sections: [
      {
        title: "Por categoria",
        columns: [
          { header: "Categoria", width: 0.34 },
          { header: "Gasto", width: 0.18, align: "right" },
          { header: "Parte", width: 0.12, align: "right" },
          { header: "Média 3 meses", width: 0.2, align: "right" },
          { header: "Variação", width: 0.16, align: "right" },
        ],
        rows: summary.categories.map((category) => [
          category.name,
          formatBRL(category.spentCents),
          pctText(category.sharePct),
          brl(category.averageCents),
          pctText(category.changePct),
        ]),
        empty: "Sem gastos no mês.",
      },
      {
        title: "Onde mais gastou",
        columns: [
          { header: "Estabelecimento", width: 0.6 },
          { header: "Compras", width: 0.15, align: "right" },
          { header: "Gasto", width: 0.25, align: "right" },
        ],
        rows: summary.topMerchants.map((merchant) => [
          merchant.merchantName,
          String(merchant.count),
          formatBRL(merchant.spentCents),
        ]),
        empty: "Sem estabelecimentos no mês.",
      },
    ],
    footer: FOOTER,
  };
}

// --- Carteira de investimentos -----------------------------------------------------------------

export function portfolioCsv(positions: Position[]): Buffer {
  const columns: CsvColumn[] = [
    { header: "Classe", kind: "text" },
    { header: "Ativo", kind: "text" },
    { header: "Ticker", kind: "text" },
    { header: "Quantidade", kind: "value" },
    { header: "Preço médio (R$)", kind: "value" },
    { header: "Custo (R$)", kind: "value" },
    { header: "Cotação (R$)", kind: "value" },
    { header: "Valor (R$)", kind: "value" },
    { header: "Valor em", kind: "value" },
    { header: "Ganho (R$)", kind: "value" },
    { header: "Rentabilidade (%)", kind: "value" },
    { header: "Parte da carteira (%)", kind: "value" },
  ];
  return toCsv(
    columns,
    positions.map((position) => [
      ASSET_CLASS_LABELS[position.assetClass],
      position.name,
      position.symbol,
      decimalComma(position.quantity),
      reais(position.averagePriceCents),
      reais(position.costCents),
      position.priceCents === null ? null : reais(position.priceCents),
      position.valueCents === null ? null : reais(position.valueCents),
      position.valuedOn === null ? null : brDate(position.valuedOn),
      position.gainCents === null ? null : reais(position.gainCents),
      decimalComma(position.returnPct),
      decimalComma(position.portfolioPct),
    ]),
  );
}

export function portfolioPdf(
  summary: InvestmentSummaryResponse,
  positions: Position[],
  allocation: AllocationResponse,
  generatedAt: Date,
): PdfReport {
  const highlights = [
    `Investido (posições com valor): ${formatBRL(summary.investedCents)}`,
    `Custo: ${formatBRL(summary.costCents)} · Ganho: ${formatBRL(summary.gainCents)} · ` +
      `Rentabilidade: ${pctText(summary.returnPct)}`,
    `Bens (valor − dívida): ${formatBRL(summary.belongings.netCents)}`,
    `Patrimônio total: ${formatBRL(summary.totalNetWorthCents)}`,
  ];
  if (summary.unvaluedPositions > 0) {
    highlights.push(
      `${summary.unvaluedPositions} posição(ões) sem cotação nem valor informado ficaram fora do total.`,
    );
  }
  return {
    title: "Carteira de investimentos",
    subtitle: `Posição em ${brDateTime(generatedAt)}`,
    highlights,
    sections: [
      {
        title: "Posições",
        columns: [
          { header: "Ativo", width: 0.3 },
          { header: "Classe", width: 0.18 },
          { header: "Valor", width: 0.18, align: "right" },
          { header: "Rentab.", width: 0.12, align: "right" },
          { header: "% carteira", width: 0.12, align: "right" },
          { header: "Valor em", width: 0.1, align: "right" },
        ],
        rows: positions.map((position) => [
          position.symbol ? `${position.symbol} · ${position.name}` : position.name,
          ASSET_CLASS_LABELS[position.assetClass],
          brl(position.valueCents),
          pctText(position.returnPct),
          pctText(position.portfolioPct),
          position.valuedOn ? brDate(position.valuedOn) : EMPTY,
        ]),
        empty: "Nenhuma posição cadastrada.",
      },
      {
        title: "Alocação por classe",
        columns: [
          { header: "Classe", width: 0.34 },
          { header: "Valor", width: 0.22, align: "right" },
          { header: "Atual", width: 0.14, align: "right" },
          { header: "Alvo do perfil", width: 0.16, align: "right" },
          { header: "Diferença (p.p.)", width: 0.14, align: "right" },
        ],
        rows: allocation.items.map((item) => [
          item.label,
          formatBRL(item.valueCents),
          pctText(item.currentPct),
          pctText(item.targetPct),
          item.differencePp === null ? EMPTY : decimalComma(item.differencePp)!,
        ]),
        empty: "Sem posições avaliadas.",
      },
    ],
    footer: FOOTER,
  };
}
