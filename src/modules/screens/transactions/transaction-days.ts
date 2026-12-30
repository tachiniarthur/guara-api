import { UNCATEGORIZED_NAME, type CategoryNames } from "@/shared/categories";
import { addDaysToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import {
  EMPTY_LABEL,
  capitalize,
  dateLabel,
  dayLabel,
  moneyLabel,
  relativeDayLabel,
} from "@/shared/format";
import type {
  Account,
  AnomalyListResponse,
  LedgerEntry,
  MoneyValue,
  SpendingTransaction,
  TransactionDay,
  TransactionRow,
} from "@/shared/schemas";

const ACCOUNT_SUFFIX: Record<Account["type"], string> = {
  checking: "",
  savings: " poupança",
  credit_card: " crédito",
};

/** O que os textos de um lançamento precisam além dele. */
export interface TransactionLabelSources {
  accountById: ReadonlyMap<string, Account>;
  categories: CategoryNames;
  /** Compras fora do padrão que ainda esperam resposta. */
  unusualIds: ReadonlySet<string>;
}

export function toLabelSources(
  accounts: readonly Account[],
  categories: CategoryNames,
  pendingAnomalies: AnomalyListResponse,
): TransactionLabelSources {
  return {
    accountById: new Map(accounts.map((account) => [account.id, account])),
    categories,
    unusualIds: new Set(pendingAnomalies.data.map((anomaly) => anomaly.transaction.id)),
  };
}

/** "Banco Dev crédito", "Banco Dev poupança", "Banco Dev"; conta que não existe mais: "—". */
export function accountLabel(account: Account | undefined): string {
  return account ? `${account.institutionName}${ACCOUNT_SUFFIX[account.type]}` : EMPTY_LABEL;
}

/** Valor do lançamento com o sinal na frente, também no zero ("−R$ 0,00"). */
export function signedAmount(
  transaction: Pick<SpendingTransaction, "direction" | "amountCents">,
): MoneyValue {
  const isDebit = transaction.direction === "debit";
  return {
    cents: isDebit ? -transaction.amountCents : transaction.amountCents,
    formatted: `${isDebit ? "−" : "+"}${moneyLabel(transaction.amountCents)}`,
  };
}

/** Lançamento na lista curta, com o dia no texto ("Hoje, 08:40 · Banco Dev crédito · Padaria"). */
export function toLedgerEntry(
  transaction: SpendingTransaction,
  sources: TransactionLabelSources,
  now: Date,
): LedgerEntry {
  const time = timeLabel(transaction);
  const day = relativeDayLabel(transaction.occurredOn, now);
  const shortDetail = `${time ? `${day}, ${time}` : day} · ${accountLabelOf(transaction, sources)}`;
  return {
    ...rowBase(transaction, sources),
    detail: `${shortDetail} · ${categoryLabelOf(transaction, sources)}`,
    shortDetail,
  };
}

/**
 * Lançamentos (do mais recente ao mais antigo) agrupados por dia. Numa lista em páginas, o total
 * do dia vem de `netCentsByDay`, porque a página pode ter só parte dele.
 */
export function toTransactionDays(
  transactions: readonly SpendingTransaction[],
  sources: TransactionLabelSources,
  now: Date,
  netCentsByDay?: ReadonlyMap<string, number>,
): TransactionDay[] {
  return [...groupByDay(transactions)].map(([date, items]) => ({
    date,
    title: dayTitle(date, now),
    total: dayTotal(netCentsByDay?.get(date) ?? netCentsOf(items)),
    items: items.map((item) => toTransactionRow(item, sources)),
  }));
}

/** Lançamentos de cada dia (`YYYY-MM-DD`), na ordem recebida. */
export function groupByDay(
  transactions: readonly SpendingTransaction[],
): Map<string, SpendingTransaction[]> {
  const itemsByDay = new Map<string, SpendingTransaction[]>();
  for (const transaction of transactions) {
    const items = itemsByDay.get(transaction.occurredOn);
    if (items) items.push(transaction);
    else itemsByDay.set(transaction.occurredOn, [transaction]);
  }
  return itemsByDay;
}

/** Entradas menos saídas do dia, sempre com sinal ("−R$ 1.259,40"). */
function dayTotal(cents: number): MoneyValue {
  return { cents, formatted: `${cents < 0 ? "−" : "+"}${moneyLabel(Math.abs(cents))}` };
}

function netCentsOf(items: readonly SpendingTransaction[]): number {
  return items.reduce(
    (sum, item) => sum + (item.direction === "debit" ? -item.amountCents : item.amountCents),
    0,
  );
}

function toTransactionRow(
  transaction: SpendingTransaction,
  sources: TransactionLabelSources,
): TransactionRow {
  const shortDetail = [timeLabel(transaction), accountLabelOf(transaction, sources)]
    .filter(Boolean)
    .join(" · ");
  return {
    ...rowBase(transaction, sources),
    detail: `${shortDetail} · ${categoryLabelOf(transaction, sources)}`,
    shortDetail,
  };
}

/** O que toda linha de lançamento mostra, sem o detalhe. */
export function rowBase(
  transaction: SpendingTransaction,
  { unusualIds }: Pick<TransactionLabelSources, "unusualIds">,
) {
  return {
    id: transaction.id,
    description: transaction.merchantName ?? transaction.description,
    direction: transaction.direction,
    isUnusual: unusualIds.has(transaction.id),
    amount: signedAmount(transaction),
  };
}

/** "08:40"; `null` quando o banco só informa a data. */
export function timeLabel({ occurredAt }: Pick<SpendingTransaction, "occurredAt">): string | null {
  return occurredAt === null ? null : dateLabel(occurredAt, "HH:mm");
}

function accountLabelOf(
  transaction: SpendingTransaction,
  { accountById }: TransactionLabelSources,
) {
  return accountLabel(accountById.get(transaction.accountId));
}

export function categoryLabelOf(
  transaction: SpendingTransaction,
  { categories }: TransactionLabelSources,
): string {
  return categories.nameOf.get(transaction.categoryId ?? "") ?? UNCATEGORIZED_NAME;
}

/** "Hoje · 5 de novembro", "Ontem · 4 de novembro", "Segunda · 2 de novembro". */
function dayTitle(day: string, now: Date): string {
  const today = dayKeyInSaoPaulo(now);
  const date = dayLabel(day, "d 'de' MMMM");
  if (day === today) return `Hoje · ${date}`;
  if (day === addDaysToDayKey(today, -1)) return `Ontem · ${date}`;
  return `${weekdayLabel(day)} · ${date}`;
}

/** "Segunda", "Sábado". */
export function weekdayLabel(day: string): string {
  return capitalize(dayLabel(day, "EEEE").replace("-feira", ""));
}
