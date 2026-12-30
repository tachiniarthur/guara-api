import { moneyLabel, moneyValue } from "@/shared/format";
import type {
  ReportTimelineDaysResponse,
  ReportTimelineResponse,
  SpendingTransaction,
} from "@/shared/schemas";
import {
  type TransactionLabelSources,
  categoryLabelOf,
  groupByDay,
} from "../transactions/transaction-days";
import { toStartLabel } from "./report-balance";
import { type ReportPeriod, toPeriodHeader } from "./report-period";
import { toReportEntry } from "./report-screen.mapper";
import { type ReportUnit, sumUnits, timelineDayLabel, toClosingBalances } from "./report-units";

interface BalanceHistory {
  period: ReportPeriod;
  units: ReportUnit[];
  accountsTotalCents: number | null;
}

/** O resumo acima da linha do tempo. */
export function toReportTimeline({
  period,
  units,
  accountsTotalCents,
  canExport,
}: BalanceHistory & { canExport: boolean }): ReportTimelineResponse {
  const incomeCents = sumUnits(units, "incomeCents");
  const spentCents = sumUnits(units, "spentCents");
  const todayCents = accountsTotalCents ?? incomeCents - spentCents;
  const startCents = todayCents - sumUnits(units, "balanceChangeCents");
  return {
    period: toPeriodHeader(period),
    start: { label: toStartLabel(period), value: moneyLabel(startCents) },
    income: { cents: incomeCents, formatted: `+${moneyLabel(incomeCents)}` },
    spent: { cents: -spentCents, formatted: `−${moneyLabel(spentCents)}` },
    today: moneyValue(todayCents),
    hasDailyBalance: period.unit === "day",
    canExport,
  };
}

/** Uma página de lançamentos por dia, com o saldo no fim de cada um. */
export function toReportTimelineDays(
  transactions: SpendingTransaction[],
  { period, units, accountsTotalCents }: BalanceHistory,
  labels: TransactionLabelSources,
): ReportTimelineDaysResponse["days"] {
  const leftoverCents = sumUnits(units, "incomeCents") - sumUnits(units, "spentCents");
  const closing = toClosingBalances(units, accountsTotalCents ?? leftoverCents);
  const closingByDay = new Map(
    period.unit === "day" ? units.map(({ key }, index) => [key, closing[index]]) : [],
  );
  return [...groupByDay(transactions)].map(([date, items]) => {
    const closingCents = closingByDay.get(date);
    return {
      date,
      title: timelineDayLabel(date),
      closingBalance: closingCents === undefined ? null : moneyValue(closingCents),
      items: items.map((transaction) => {
        const entry = toReportEntry(transaction, labels);
        const category =
          transaction.direction === "credit" ? "Entrada" : categoryLabelOf(transaction, labels);
        return { ...entry, detail: `${entry.detail} · ${category}` };
      }),
    };
  });
}
