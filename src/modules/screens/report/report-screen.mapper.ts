import { countLabel, moneyLabel, moneyValue, percentValue, compactDayLabel } from "@/shared/format";
import type {
  ReportBreakdownItem,
  ReportEntry,
  ReportMovement,
  ReportScreenResponse,
  SpendingSummaryResponse,
  SpendingTransaction,
  Transaction,
} from "@/shared/schemas";
import {
  type TransactionLabelSources,
  accountLabel,
  signedAmount,
  timeLabel,
} from "../transactions/transaction-days";
import { type BalanceSources, toReportBalance } from "./report-balance";
import { toReportComparison } from "./report-comparison";
import { toReportFlow } from "./report-flow";
import { toPeriodHeader } from "./report-period";
import { sumUnits } from "./report-units";

/** Com mais categorias que isto, as menores somam em "Outros". */
const MAX_BREAKDOWN_ITEMS = 5;

export interface ReportSources extends BalanceSources {
  previousMonth: BalanceSources["currentMonth"] | null;
  /** Gasto por categoria no período, do maior ao menor. */
  categoryTotals: Array<{ name: string; spentCents: number }>;
  summary: SpendingSummaryResponse;
  movements: { count: number; largest: Transaction[] };
  labels: Pick<TransactionLabelSources, "accountById" | "unusualIds">;
  canExport: boolean;
}

/** Monta o relatório do período. */
export function toReportScreen(sources: ReportSources): ReportScreenResponse {
  const { period, units, currentMonth, previousMonth, movements, labels, canExport } = sources;
  const incomeCents = sumUnits(units, "incomeCents");
  const spentCents = sumUnits(units, "spentCents");
  return {
    hasMovements: units.some((unit) => unit.incomeCents !== 0 || unit.spentCents !== 0),
    period: toPeriodHeader(period),
    canExport,
    totals: {
      income: moneyValue(incomeCents),
      spent: moneyValue(spentCents),
      leftover: toLeftover(incomeCents, spentCents),
    },
    breakdown: toBreakdown(sources.categoryTotals),
    balance: toReportBalance(sources),
    flow: toReportFlow(period, units, currentMonth),
    movements: {
      items: movements.largest
        .toSorted((a, b) => momentOf(b).localeCompare(momentOf(a)))
        .map((transaction) => toMovement(transaction, labels)),
      linkLabel: `Ver ${countLabel(movements.count, "lançamento", "lançamentos")}`,
    },
    comparison: toReportComparison(sources.summary, currentMonth, previousMonth),
  };
}

function toLeftover(incomeCents: number, spentCents: number) {
  const leftCents = incomeCents - spentCents;
  const isNegative = leftCents < 0;
  return {
    label: isNegative ? "Faltou" : "Sobrou",
    value: moneyLabel(Math.abs(leftCents)),
    isNegative,
    note:
      incomeCents > 0 && !isNegative
        ? `${Math.round((leftCents / incomeCents) * 100)}% do que entrou`
        : null,
  };
}

function toBreakdown(totals: ReportSources["categoryTotals"]): ReportBreakdownItem[] {
  const totalCents = totals.reduce((sum, { spentCents }) => sum + spentCents, 0);
  const toItem = (label: string, spentCents: number, isOther: boolean) => ({
    label,
    spent: moneyValue(spentCents),
    share: percentValue(Math.round((spentCents / totalCents) * 100)),
    isOther,
  });
  const shownCount = totals.length > MAX_BREAKDOWN_ITEMS ? MAX_BREAKDOWN_ITEMS - 1 : totals.length;
  const shown = totals.slice(0, shownCount);
  const others = totals.slice(shownCount);
  if (totalCents <= 0) return [];
  return [
    ...shown.map(({ name, spentCents }) => toItem(name, spentCents, false)),
    ...(others.length > 0
      ? [
          toItem(
            "Outros",
            others.reduce((sum, { spentCents }) => sum + spentCents, 0),
            true,
          ),
        ]
      : []),
  ];
}

function toMovement(transaction: Transaction, labels: ReportSources["labels"]): ReportMovement {
  return {
    ...toReportEntry(transaction, labels),
    dateLabel: compactDayLabel(transaction.occurredOn),
  };
}

/** Um lançamento do relatório, com a conta e a hora no detalhe. */
export function toReportEntry(
  transaction: SpendingTransaction,
  { accountById, unusualIds }: ReportSources["labels"],
): ReportEntry {
  const account = accountLabel(accountById.get(transaction.accountId));
  const time = timeLabel(transaction);
  return {
    id: transaction.id,
    description: transaction.merchantName ?? transaction.description,
    direction: transaction.direction,
    isUnusual: unusualIds.has(transaction.id),
    amount: signedAmount(transaction),
    detail: time ? `${account} · ${time}` : account,
  };
}

function momentOf({ occurredAt, occurredOn }: Transaction): string {
  return occurredAt ?? occurredOn;
}
